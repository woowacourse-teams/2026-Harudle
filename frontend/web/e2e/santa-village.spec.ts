import { expect, test, type Page } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';

// 목 서버가 심어 둔 마을이다. 내 마을에는 편지가 4통 있다.
const MY_VILLAGE_ID = '5a17a000-0000-4000-8000-000000000001';
const FRIEND_VILLAGE_ID = '5a17a000-0000-4000-8000-000000000002';

const villageBuilt = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    (): boolean => {
      const loader = document.querySelector(
        '[aria-label="마을을 불러오는 중"]',
      );
      return (
        loader !== null && getComputedStyle(loader).visibility === 'hidden'
      );
    },
    null,
    { timeout: 90_000 },
  );
};

// 편지함은 편지가 모이는 곳을 눌러 연다. 그 발치에 붙은 편지 수 표시 바로 위를 누른다.
const openMailbox = async (page: Page): Promise<void> => {
  const badge = page.locator('.village-badges div').first();
  await expect(badge).toBeVisible();
  const box = await badge.boundingBox();
  if (!box) throw new Error('편지 수 표시를 찾지 못했어요.');
  await page.mouse.click(box.x + box.width / 2, box.y - 40);
};

test.describe('산타마을', () => {
  test.setTimeout(180_000);

  test('친구는 편지를 쓰고 가입한 뒤 돌아와 조각을 놓아 보낸다', async ({
    page,
  }) => {
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);

    await page.getByRole('button', { name: '네컷만화 편지 쓰기' }).click();
    await page
      .getByLabel('네컷만화로 만들 이야기')
      .fill('올해 겨울에 같이 눈사람 만들고 코코아 마신 날');
    await page.getByLabel('내 이름').fill('유나');
    await page.getByRole('button', { name: '만화 그리기 시작' }).click();
    await page.getByRole('button', { name: '가입하고 계속하기' }).click();

    await expect(page).toHaveURL('/login');
    await page.getByRole('button', { name: '카카오로 계속하기' }).click();
    await expect(page).toHaveURL(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await expect(
      page.getByText(/산타가 네컷만화를 그리고 있어요|네컷만화를 다 그렸어요/),
    ).toBeVisible();

    await page.getByRole('button', { name: '눈사람', exact: true }).click();
    await page.getByRole('button', { name: '대', exact: true }).click();
    await page.getByRole('button', { name: '여기에 놓기' }).click();

    const sent = page.getByRole('dialog', { name: '네컷 편지를 보냈어요' });
    await expect(sent).toBeVisible({ timeout: 40_000 });
    await expect(sent.getByRole('img')).toBeVisible();
    await expect(sent).toContainText('연준의 마을에 놓였어요');
  });

  test.describe('마을 주인', () => {
    test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

    test('12월 25일 전에는 봉한 편지만 본다', async ({ page }) => {
      await page.goto(`/village/${MY_VILLAGE_ID}`);
      await villageBuilt(page);
      await openMailbox(page);

      const mailbox = page.getByRole('dialog', { name: /편지함 4통/ });
      await expect(mailbox).toBeVisible();
      await expect(mailbox.getByText(/12월 25일에 열려요/)).toBeVisible();
      await expect(
        mailbox.getByRole('button', { name: /하준의 선물 더미/ }),
      ).toBeVisible();
      await expect(mailbox.getByRole('img')).toHaveCount(0);
    });

    test('편지가 열리면 네컷만화를 한 장씩 넘겨 본다', async ({ page }) => {
      await page.goto(`/village/${MY_VILLAGE_ID}?opened`);
      await villageBuilt(page);
      await openMailbox(page);

      const mailbox = page.getByRole('dialog', { name: /편지함 4통/ });
      await expect(mailbox.getByRole('img', { name: /네컷만화/ })).toHaveCount(
        4,
      );
      await expect(mailbox.getByText(/12월 25일에 열려요/)).toHaveCount(0);
    });
  });
});
