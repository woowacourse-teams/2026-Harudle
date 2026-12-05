import { expect, test, type Page } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';
import { setSearchEntryGroup } from './searchEntry';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';

const MEMBER_ID = '00000000-0000-4000-8000-000000000100';
const VIEWER_ID = '08d69a34-6d70-4d42-a158-671bc67733c9';

test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

test('대문자 UUID로 본인 프로필에 접근하면 선택한 탭을 마이페이지에서 이어서 본다', async ({
  page,
}) => {
  await page.goto(`/users/${VIEWER_ID.toUpperCase()}?tab=characters`);

  await expect(page).toHaveURL('/mypage?tab=characters');
  await expect(
    page.getByRole('heading', { name: '프로필', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '캐릭터' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: /^지우 · / })).toBeVisible();
});

test('공개 피드에서 작성자를 팔로우하면 마이페이지 팔로잉 목록에 나타난다', async ({
  page,
}) => {
  await setSearchEntryGroup(page, 'tab');
  await page.goto('/');
  await expect(
    page.getByRole('navigation').getByRole('button', { name: '검색' }),
  ).toBeVisible();
  await page
    .getByRole('article')
    .getByRole('link', { name: '네오', exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(`/users/${MEMBER_ID}`);
  await expect(
    page.getByRole('heading', { name: '네오', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '팔로워 0', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '팔로우', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '팔로워 1', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '팔로우 취소', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: '프로필', exact: true })
    .click();
  await page.getByRole('button', { name: '팔로잉 1', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: '네오', exact: true })
    .click();
  await page.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await expect(page).toHaveURL('/mypage');
  await page.getByRole('button', { name: '팔로잉 1', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: '네오', exact: true })
    .click();
  await page.getByRole('button', { name: '팔로우 취소', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '팔로워 0', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await page.getByRole('button', { name: '팔로잉 0', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByText('아직 팔로우한 사람이 없어요.'),
  ).toBeVisible();
});

test('프로필 사진을 선택하고 되돌려도 아래 입력 요소의 위치가 바뀌지 않는다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/mypage');
  await page.getByRole('button', { name: '프로필 수정' }).click();

  const uploadButton = page.getByRole('button', { name: '내 사진 불러오기' });
  const nicknameInput = page.getByLabel('닉네임');
  const uploadPosition = await uploadButton.boundingBox();
  const nicknamePosition = await nicknameInput.boundingBox();
  expect(uploadPosition).not.toBeNull();
  expect(nicknamePosition).not.toBeNull();

  await page.getByRole('button', { name: '기니피그 프로필 사진' }).click();
  const restoreButton = page.getByRole('button', { name: '되돌리기' });
  await expect(restoreButton).toBeVisible();
  expect(await uploadButton.boundingBox()).toEqual(uploadPosition);
  expect(await nicknameInput.boundingBox()).toEqual(nicknamePosition);

  await restoreButton.click();
  await expect(restoreButton).toBeHidden();
  expect(await uploadButton.boundingBox()).toEqual(uploadPosition);
  expect(await nicknameInput.boundingBox()).toEqual(nicknamePosition);
});

const openFromFollowPush = async (page: Page): Promise<void> => {
  await page.addInitScript(
    ({ actorUserId, recipientUserId }) => {
      const payload = {
        actorUserId,
        recipientUserId,
        eventId: '00000000-0000-4000-8000-000000000001',
      };
      let pending = true;
      Object.defineProperties(window, {
        isHarudleApp: { configurable: true, value: true },
        ReactNativeWebView: {
          configurable: true,
          value: {
            postMessage: (raw: string): void => {
              const message = JSON.parse(raw);
              if (
                message.type === 'push.followHandled' &&
                message.eventId === payload.eventId
              ) {
                pending = false;
              }
              if (message.type !== 'push.followReady') return;
              sessionStorage.setItem('test:follow-bridge-ready', 'true');
              if (pending) {
                window.dispatchEvent(
                  new CustomEvent('harudle:message', {
                    detail: { type: 'push.followOpened', payload },
                  }),
                );
              }
            },
          },
        },
      });
      localStorage.setItem(
        'harudle.push.preference',
        JSON.stringify({ userId: recipientUserId, enabled: true }),
      );
    },
    { actorUserId: MEMBER_ID, recipientUserId: VIEWER_ID },
  );

  await page.goto('/');
};

test('새 팔로워 푸시로 앱을 열면 로그인 복원 뒤 팔로우한 회원의 프로필로 이동한다', async ({
  page,
}) => {
  await openFromFollowPush(page);

  await expect(page).toHaveURL(`/users/${MEMBER_ID}`);
  await expect(
    page.getByRole('heading', { name: '네오', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await expect(page).toHaveURL('/');
});

test('필수 동의를 마친 뒤 대기 중인 팔로우 푸시가 프로필을 연다', async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({
    [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.agreementRequired,
  });
  await openFromFollowPush(page);

  await expect(page).toHaveURL('/consent');
  const agree = page.getByRole('checkbox', { name: '모두 확인하고 동의하기' });
  await expect(agree).toBeVisible();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem('test:follow-bridge-ready'),
    ),
  ).toBeNull();
  await agree.check();
  await page.getByRole('button', { name: '동의하고 시작하기' }).click();

  await expect(page).toHaveURL(`/users/${MEMBER_ID}`);
  await expect(
    page.getByRole('heading', { name: '네오', exact: true }),
  ).toBeVisible();
});
