import {
  expect,
  test,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';

const NOTIFICATIONS_PATH = '/api/v1/notifications';
const READ_ALL_PATH = '/api/v1/notifications/read-all';

// 알림 요청을 보낸 순서대로 `GET /api/v1/notifications` 형식으로 모은다.
const recordNotificationRequests = (page: Page): string[] => {
  const requests: string[] = [];
  page.on('request', (request): void => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith(NOTIFICATIONS_PATH))
      requests.push(`${request.method()} ${pathname}`);
  });
  return requests;
};

// 문서에 `data-hold-notifications`가 있으면 목록 조회를 `release-notifications` 이벤트까지 붙잡는다.
const holdNotificationListOnDemand = async (page: Page): Promise<void> => {
  await page.addInitScript((): void => {
    const browserFetch = window.fetch.bind(window);
    window.fetch = async (
      ...args: Parameters<typeof fetch>
    ): Promise<Response> => {
      const [input, init] = args;
      const isList =
        typeof input === 'string' &&
        new URL(input, window.location.href).pathname ===
          '/api/v1/notifications' &&
        (init?.method === undefined || init.method === 'GET');
      if (isList && document.documentElement.dataset.holdNotifications)
        await new Promise<void>((resolve): void => {
          window.addEventListener(
            'release-notifications',
            (): void => resolve(),
            { once: true },
          );
        });
      return browserFetch(...args);
    };
  });
};

const holdList = (page: Page): Promise<void> =>
  page.evaluate((): void => {
    document.documentElement.dataset.holdNotifications = 'true';
  });

const releaseList = (page: Page): Promise<void> =>
  page.evaluate((): void => {
    delete document.documentElement.dataset.holdNotifications;
    window.dispatchEvent(new Event('release-notifications'));
  });

// 알림창을 열면 버튼 이름이 먼저 바뀌므로 전체 읽기는 응답으로 기다린다.
const waitForReadAll = (page: Page): Promise<Response> =>
  page.waitForResponse(
    (response): boolean =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname === READ_ALL_PATH &&
      response.status() === 204,
  );

const notificationSheet = (page: Page): Locator =>
  page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: '알림', exact: true }),
  });

const newNotifications = (sheet: Locator): Locator =>
  sheet
    .getByRole('region', { name: '새로운 알림', exact: true })
    .getByRole('listitem');

const unreadBell = (page: Page): Locator =>
  page.getByRole('button', { name: '새 알림 있음, 알림 열기', exact: true });

const readBell = (page: Page): Locator =>
  page.getByRole('button', { name: '알림 열기', exact: true });

test.describe('피드 인앱 알림', (): void => {
  test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

  test('종 배지에 전체 미읽음 수를 표시하고 알림창을 열면 목록 조회 뒤 전체 읽기를 한 번 보내 배지를 지운다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    const bell = unreadBell(page);
    await expect(bell).toHaveText('30');
    const create = await page
      .getByRole('button', { name: '네컷만화 만들기', exact: true })
      .boundingBox();
    const notification = await bell.boundingBox();
    expect(create?.x).toBeLessThan(notification?.x ?? 0);

    const requestsBeforeOpen = requests.length;
    const readAll = waitForReadAll(page);
    await bell.click();
    const sheet = notificationSheet(page);
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAll;
    await expect(readBell(page)).toHaveText('');
    expect(requests.slice(requestsBeforeOpen)).toEqual([
      `GET ${NOTIFICATIONS_PATH}`,
      `PATCH ${READ_ALL_PATH}`,
    ]);
    await expect(
      sheet.getByRole('button', { name: '전체 읽기', exact: true }),
    ).toHaveCount(0);
  });

  test('미읽음이 99개를 넘으면 배지를 99+로 줄인다', async ({
    page,
  }): Promise<void> => {
    await page.addInitScript((): void => {
      const browserFetch = window.fetch.bind(window);
      window.fetch = async (
        ...args: Parameters<typeof fetch>
      ): Promise<Response> => {
        const [input, init] = args;
        const response = await browserFetch(...args);
        const isList =
          typeof input === 'string' &&
          new URL(input, window.location.href).pathname ===
            '/api/v1/notifications' &&
          (init?.method === undefined || init.method === 'GET');
        if (!isList || !response.ok) return response;
        const data: unknown = await response.json();
        return Response.json({
          ...(data as Record<string, unknown>),
          unreadCount: 120,
        });
      };
    });
    await page.goto('/');
    await expect(unreadBell(page)).toHaveText('99+');
  });

  test('다시 열면 이미 읽은 알림을 기간별 구역에 두고 전체 읽기를 다시 보내지 않는다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    const readAll = waitForReadAll(page);
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAll;
    await sheet.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(sheet).toBeHidden();

    await readBell(page).click();
    await expect(sheet.getByRole('listitem')).toHaveCount(20);
    await expect(
      sheet.getByRole('region', { name: '새로운 알림', exact: true }),
    ).toHaveCount(0);
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toEqual([`PATCH ${READ_ALL_PATH}`]);
  });

  test('알림을 누르면 단건 읽음 요청 없이 해당 피드로 이동한다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    const readAll = waitForReadAll(page);
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await readAll;
    await sheet
      .getByRole('button', { name: /모모님이 좋아요를 눌렀습니다/ })
      .first()
      .click();
    await expect(page).toHaveURL('/feeds/00000000-0000-4000-8000-000000000001');
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toEqual([`PATCH ${READ_ALL_PATH}`]);
  });

  test('목록 조회에 실패하면 전체 읽기를 보내지 않고 다시 시도로 목록을 받으면 그때 보낸다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    await expect(unreadBell(page)).toHaveText('30');
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.notificationsListFailure,
    });
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(sheet.getByRole('alert')).toContainText(
      '알림을 불러오지 못했어요.',
    );
    await expect(sheet.getByRole('listitem')).toHaveCount(0);
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toHaveLength(0);

    await page.setExtraHTTPHeaders({});
    const readAll = waitForReadAll(page);
    await sheet.getByRole('button', { name: '다시 시도', exact: true }).click();
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAll;
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toEqual([`PATCH ${READ_ALL_PATH}`]);
  });

  test('전체 읽기에 실패하면 안내 없이 배지를 남기고 다음에 열 때 다시 보낸다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    await expect(unreadBell(page)).toHaveText('30');
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.notificationsReadFailure,
    });
    const readAllFailed = page.waitForResponse(
      (response): boolean =>
        new URL(response.url()).pathname === READ_ALL_PATH &&
        response.status() === 503,
    );
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAllFailed;
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(
      page.getByText('알림을 읽음으로 표시하지 못했어요', { exact: false }),
    ).toHaveCount(0);
    await sheet.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(unreadBell(page)).toHaveText('30');

    await page.setExtraHTTPHeaders({});
    const readAll = waitForReadAll(page);
    await unreadBell(page).click();
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAll;
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toEqual([`PATCH ${READ_ALL_PATH}`, `PATCH ${READ_ALL_PATH}`]);
  });

  test('다시 열면 이전 목록을 비우고 조회가 끝난 뒤에 목록과 더 보기를 보여 준다', async ({
    page,
  }): Promise<void> => {
    await holdNotificationListOnDemand(page);
    await page.goto('/');
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(sheet.getByRole('listitem')).toHaveCount(20);
    await sheet.getByRole('button', { name: '닫기', exact: true }).click();

    await holdList(page);
    await readBell(page).click();
    await expect(sheet.getByRole('listitem')).toHaveCount(0);
    await expect(
      sheet.getByRole('button', { name: '더 보기', exact: true }),
    ).toHaveCount(0);

    await releaseList(page);
    await expect(sheet.getByRole('listitem')).toHaveCount(20);
    await expect(
      sheet.getByRole('button', { name: '더 보기', exact: true }),
    ).toBeVisible();
  });

  test('목록 조회 중 다른 화면으로 이동하면 요청을 취소하고 오류를 안내하지 않는다', async ({
    page,
  }): Promise<void> => {
    await holdNotificationListOnDemand(page);
    const requests = recordNotificationRequests(page);
    await page.goto('/');
    await expect(unreadBell(page)).toHaveText('30');
    await holdList(page);
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page
      .getByRole('navigation')
      .getByRole('button', { name: '프로필', exact: true })
      .click();
    await expect(page).toHaveURL('/mypage');

    await releaseList(page);
    await expect(
      page.getByText('알림을 불러오지 못했어요', { exact: false }),
    ).toHaveCount(0);
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toHaveLength(0);
  });

  test('더 보기로 받은 알림은 이미 전체 읽기로 읽음이 되어 새 알림 구역에 넣지 않는다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    const readAll = waitForReadAll(page);
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(newNotifications(sheet)).toHaveCount(20);
    await readAll;
    await sheet.getByRole('button', { name: '더 보기', exact: true }).click();
    await expect(sheet.getByRole('listitem')).toHaveCount(30);
    await expect(newNotifications(sheet)).toHaveCount(20);
    await expect(
      sheet.getByRole('button', { name: '더 보기', exact: true }),
    ).toHaveCount(0);
  });

  test('목록을 끝까지 내려도 알림 제목과 닫기 버튼이 위에 남고 닫으면 종으로 초점이 돌아간다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    await unreadBell(page).click();
    const sheet = notificationSheet(page);
    await expect(sheet.getByRole('listitem')).toHaveCount(20);
    await sheet
      .getByRole('button', { name: '더 보기', exact: true })
      .scrollIntoViewIfNeeded();
    await expect(
      sheet.getByRole('heading', { name: '알림', exact: true }),
    ).toBeInViewport();
    await expect(
      sheet.getByRole('button', { name: '닫기', exact: true }),
    ).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(readBell(page)).toBeFocused();
  });

  test('알림이 없으면 전체 읽기를 보내지 않고 빈 목록을 안내하며 배경 클릭으로 닫는다', async ({
    page,
  }): Promise<void> => {
    const requests = recordNotificationRequests(page);
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.notificationsEmpty,
    });
    await page.goto('/');
    await readBell(page).click();
    const sheet = notificationSheet(page);
    await expect(sheet).toContainText('아직 도착한 알림이 없어요.');
    expect(
      requests.filter((request): boolean => request.startsWith('PATCH')),
    ).toHaveLength(0);
    await page.mouse.click(5, 5);
    await expect(sheet).toBeHidden();
  });
});

test('비회원은 생성 버튼을 사용할 수 있지만 알림 버튼과 알림 요청은 없다', async ({
  page,
}): Promise<void> => {
  const notifications: string[] = [];
  page.on('request', (request): void => {
    if (request.url().includes('/api/v1/notifications'))
      notifications.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: '네컷만화 만들기 체험 열기' }).click();
  await expect(
    page.getByRole('dialog').getByRole('textbox', { name: '오늘의 이야기' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /알림 열기/ })).toHaveCount(0);
  expect(notifications).toHaveLength(0);
});
