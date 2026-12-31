import { expect, test, type Page } from '@playwright/test';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';
import { AUTHENTICATED_STORAGE_STATE } from './auth';

test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

const goToSetting = async (
  page: Page,
  scenario?: (typeof MOCK_SCENARIOS)[keyof typeof MOCK_SCENARIOS],
  path = '/setting',
) => {
  await page.setExtraHTTPHeaders(
    scenario ? { [MOCK_SCENARIO_HEADER]: scenario } : {},
  );
  await page.goto(path);
};

const expectSettingMenu = async (page: Page) => {
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
};

const expectAccount = async (page: Page) => {
  await expect(page.getByText('카카오', { exact: true })).toBeVisible();
  await expect(page.getByText('하루들', { exact: true })).toBeVisible();
};

test.describe('설정', () => {
  test('설정 페이지는 하단 메뉴 없이 메뉴를 보여주고 뒤로가기로 마이페이지에 돌아간다', async ({
    page,
  }) => {
    await goToSetting(page);

    await expectSettingMenu(page);
    await expect(page.getByRole('navigation')).toHaveCount(0);

    await page.getByRole('link', { name: '마이페이지로 돌아가기' }).click();

    await expect(page).toHaveURL('/mypage');
  });

  test('계정 정보를 불러오지 못하면 다시 불러오기 버튼으로 재시도할 수 있다', async ({
    page,
  }) => {
    await goToSetting(page, MOCK_SCENARIOS.profileFailure, '/setting/account');

    const errorPage = page.getByRole('alert');
    await expect(errorPage.getByText('설정을 불러오지 못했어요')).toBeVisible();
    await expect(
      errorPage.getByText(
        '설정 정보를 불러오지 못했습니다. 다시 시도해주세요.',
      ),
    ).toBeVisible();

    await page.setExtraHTTPHeaders({});
    await page.getByRole('button', { name: '다시 불러오기' }).click();

    await expectAccount(page);
  });

  test('계정 정보에서 로그인 계정을 확인하고 회원 탈퇴 확인창을 연다', async ({
    page,
  }) => {
    await goToSetting(page);
    await expectSettingMenu(page);

    await page.getByRole('link', { name: '계정 정보' }).click();

    await expect(page).toHaveURL('/setting/account');
    await expectAccount(page);
    await page.getByRole('button', { name: '회원 탈퇴' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      '정말 탈퇴하시겠어요?',
    );
    await page.getByRole('button', { name: '더 둘러보기' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('로그아웃하면 페이지를 다시 불러와 이전 사용자 피드를 초기화하고 로그인 안내를 보여준다', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(
      page.getByRole('button', { name: '옵션 더보기 아이콘' }).first(),
    ).toBeVisible();
    await page
      .getByRole('navigation')
      .getByRole('button', { name: '프로필' })
      .click();
    await page.getByRole('link', { name: '설정', exact: true }).click();
    await expectSettingMenu(page);
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.authRefreshFailure,
    });
    await Promise.all([
      page.waitForRequest(
        (request): boolean =>
          request.isNavigationRequest() &&
          request.resourceType() === 'document' &&
          new URL(request.url()).pathname === '/',
      ),
      page.getByRole('button', { name: '로그아웃' }).click(),
    ]);

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('combobox')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(
      page.getByRole('button', { name: '옵션 더보기 아이콘' }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => ({
        hasEverLoggedIn: localStorage.getItem('harudle.has-ever-logged-in'),
        hasCompletedOAuth: localStorage.getItem('harudle.has-completed-oauth'),
      })),
    ).toEqual({ hasEverLoggedIn: 'true', hasCompletedOAuth: null });
    await page
      .getByRole('navigation')
      .getByRole('button', { name: '프로필' })
      .click();
    await expect(page.getByRole('dialog')).toContainText(
      '로그인하고 계속할까요?',
    );
  });

  test('다른 탭에서 로그아웃하면 기존 토큰이 있어도 다음 인증 요청을 차단한다', async ({
    page,
    context,
  }) => {
    await goToSetting(page);
    await expectSettingMenu(page);
    const otherPage = await context.newPage();
    await goToSetting(otherPage);
    await expectSettingMenu(otherPage);

    await context.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.authRefreshFailure,
    });
    await page.getByRole('button', { name: '로그아웃' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('combobox')).toBeVisible();

    const logoutRequests: string[] = [];
    otherPage.on('request', (request) => {
      if (request.url().endsWith('/api/v1/auth/logout')) {
        logoutRequests.push(request.url());
      }
    });
    await otherPage.getByRole('button', { name: '로그아웃' }).click();

    await expect(otherPage).toHaveURL('/');
    await expect(otherPage.getByRole('combobox')).toBeVisible();
    expect(logoutRequests).toEqual([]);
    await otherPage.close();
  });

  test('로그아웃에 실패하면 실패 안내를 보여주고 설정 페이지에 머문다', async ({
    page,
  }) => {
    await goToSetting(page, MOCK_SCENARIOS.logoutFailure);
    await expectSettingMenu(page);

    await page.getByRole('button', { name: '로그아웃' }).click();

    await expect(
      page.getByText('로그아웃에 실패했습니다. 다시 시도해주세요.'),
    ).toBeVisible();
    await expect(page).toHaveURL('/setting');
  });
});
