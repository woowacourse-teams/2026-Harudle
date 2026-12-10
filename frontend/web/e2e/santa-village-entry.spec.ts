import { expect, test } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';

const CARD = '나만의 산타마을';
const MY_VILLAGE_ID = '5a17a000-0000-4000-8000-000000000001';
// 목 서버는 지금 시각으로 편지함 개봉을 정하므로 실행 날짜와 상관없이 같은 결과를 보도록 시계를 고정한다.
const BEFORE_OPEN = new Date('2026-12-20T12:00:00+09:00');
const AFTER_OPEN = new Date('2026-12-25T12:00:00+09:00');

test.describe('홈 피드의 산타마을 카드', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(BEFORE_OPEN);
    await page.addInitScript((): void => {
      localStorage.setItem('harudle.guest-trial.guide-seen', 'true');
    });
  });

  test.describe('앱의 회원', () => {
    test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript((): void => {
        Reflect.set(window, 'isHarudleApp', true);
      });
    });

    test('마을이 없으면 카드를 눌러 마을 만들기 화면으로 간다', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      // 목 서버는 ?fresh가 붙은 주소에서 마을이 없는 회원으로 답한다.
      await page.goto('/?fresh');
      const card = page.getByRole('region', { name: CARD });
      await expect(card).toContainText('12월 25일 개봉');

      await card.getByRole('link', { name: /마을 만들기/ }).click();

      await expect(page).toHaveURL('/village/new');
      await expect(
        page.getByRole('group', { name: '편지가 모이는 곳' }),
      ).toBeVisible({ timeout: 90_000 });
    });

    test('마을 주인은 새 편지 수를 보고, 접어 둔 띠로도 내 마을에 간다', async ({
      page,
    }) => {
      await page.goto('/');
      const card = page.getByRole('region', { name: CARD });
      await expect(card).toContainText(/새 편지 \d통이 왔어요/);

      await card.getByRole('button', { name: '산타마을 카드 접기' }).click();
      const band = page.getByRole('region', { name: CARD });
      await expect(
        band.getByRole('link', { name: /내 산타마을/ }),
      ).toHaveAttribute('href', `/village/${MY_VILLAGE_ID}`);
      await expect(
        band.getByRole('button', { name: '산타마을 안내 닫기' }),
      ).toHaveCount(0);

      await page.reload();
      await expect(
        page.getByRole('link', { name: /내 산타마을.*새 편지/ }),
      ).toBeVisible();
    });

    test('12월 25일이 지나 피드를 새로고침하면 편지가 열렸다고 알린다', async ({
      page,
    }) => {
      await page.goto('/');
      const card = page.getByRole('region', { name: CARD });
      await expect(card).toContainText(/새 편지 \d통이 왔어요/);

      await page.clock.setFixedTime(AFTER_OPEN);
      await page.getByRole('button', { name: '홈' }).click();

      await expect(card).toContainText('네컷 편지가 열렸어요');
      await expect(card).not.toContainText('12월 25일 개봉');
    });
  });

  test('웹에서는 카드를 누르면 앱 설치 안내를 띄운다', async ({ page }) => {
    await page.goto('/');

    await page
      .getByRole('region', { name: CARD })
      .getByRole('button', { name: /앱에서 마을 만들기/ })
      .click();

    const sheet = page.getByRole('dialog').filter({
      hasText: '산타마을은 하루들 앱에서 만들 수 있어요',
    });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('link').first()).toHaveAttribute(
      'href',
      /apps\.apple\.com|play\.google\.com/,
    );
  });
});
