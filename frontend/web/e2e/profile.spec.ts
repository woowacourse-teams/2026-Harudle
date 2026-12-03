import { expect, test } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';

const MEMBER_ID = '00000000-0000-4000-8000-000000000100';

test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

test('공개 피드에서 작성자를 팔로우하면 마이페이지 팔로잉 목록에 나타난다', async ({
  page,
}) => {
  await page.goto('/');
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

  await page
    .getByRole('navigation')
    .getByRole('button', { name: '마이페이지', exact: true })
    .click();
  await page.getByRole('button', { name: '팔로잉 1', exact: true }).click();
  await page.getByRole('link', { name: '네오 팔로잉', exact: true }).click();
  await page.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await expect(page).toHaveURL('/mypage?tab=following');
  await page.getByRole('link', { name: '네오 팔로잉', exact: true }).click();
  await page.getByRole('button', { name: '팔로우 취소', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '팔로워 0', exact: true }),
  ).toBeVisible();

  await page
    .getByRole('navigation')
    .getByRole('button', { name: '마이페이지', exact: true })
    .click();
  await page.getByRole('button', { name: '팔로잉 0', exact: true }).click();
  await expect(page.getByText('아직 팔로우한 사람이 없어요.')).toBeVisible();
});
