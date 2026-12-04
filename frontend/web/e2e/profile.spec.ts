import { expect, test } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';
import { setSearchEntryGroup } from './searchEntry';

const MEMBER_ID = '00000000-0000-4000-8000-000000000100';
const VIEWER_ID = '08d69a34-6d70-4d42-a158-671bc67733c9';

test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

test('대문자 UUID로 본인 프로필에 접근하면 선택한 탭을 마이페이지에서 이어서 본다', async ({
  page,
}) => {
  await page.goto(`/users/${VIEWER_ID.toUpperCase()}?tab=followers`);

  await expect(page).toHaveURL('/mypage?tab=followers');
  await expect(page.getByRole('heading', { name: '마이페이지' })).toBeVisible();
  await expect(page.getByRole('button', { name: '팔로워 0' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('아직 팔로워가 없어요.')).toBeVisible();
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
