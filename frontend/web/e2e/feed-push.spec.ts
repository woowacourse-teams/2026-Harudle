import { expect, test, type Response } from '@playwright/test';
import { FEED_DETAIL_COPY } from '../src/pages/feed-detail/copy';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';
import { AUTHENTICATED_STORAGE_STATE } from './auth';

const feedId = '00000000-0000-4000-8000-000000000001';
const firstEventId = '00000000-0000-4000-8000-000000000002';
const nextEventId = '00000000-0000-4000-8000-000000000003';
const feedPath = `/feeds/${feedId}`;

const isFeedResponse = (response: Response, suffix: string): boolean =>
  response.request().method() === 'GET' &&
  new URL(response.url()).pathname === `/api/v1${feedPath}${suffix}`;

test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

test('대기 중인 새 피드 푸시로 상세를 열고 같은 피드의 새 푸시로 상세와 댓글을 다시 읽는다', async ({
  page,
}): Promise<void> => {
  await page.setExtraHTTPHeaders({
    [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.agreementRequired,
  });
  await page.addInitScript(
    (payload) => {
      let pending = true;
      Object.defineProperty(window, 'ReactNativeWebView', {
        configurable: true,
        value: {
          postMessage: (raw: string): void => {
            if (
              raw ===
              JSON.stringify({
                type: 'push.feedHandled',
                eventId: payload.eventId,
              })
            ) {
              pending = false;
            }
            if (raw !== JSON.stringify({ type: 'push.feedReady' })) return;
            sessionStorage.setItem('test:feed-bridge-ready', 'true');
            if (pending) {
              window.dispatchEvent(
                new CustomEvent('harudle:message', {
                  detail: { type: 'push.feedOpened', payload },
                }),
              );
            }
          },
        },
      });
    },
    { feedId, eventId: firstEventId },
  );

  await page.goto('/');
  await expect(page).toHaveURL('/consent');
  const agree = page.getByRole('checkbox', { name: '모두 확인하고 동의하기' });
  await expect(agree).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem('test:feed-bridge-ready')),
  ).toBeNull();

  await agree.check();
  await page.getByRole('button', { name: '동의하고 시작하기' }).click();
  await expect(page).toHaveURL(feedPath);
  await expect(page.getByRole('article')).toBeVisible();

  const draft = page.getByPlaceholder(FEED_DETAIL_COPY.commentPlaceholder);
  await draft.fill('작성 중인 댓글');

  await Promise.all([
    page.waitForResponse((response) => isFeedResponse(response, '')),
    page.waitForResponse((response) => isFeedResponse(response, '/comments')),
    page.evaluate(
      (payload) => {
        window.dispatchEvent(
          new CustomEvent('harudle:message', {
            detail: { type: 'push.feedOpened', payload },
          }),
        );
      },
      { feedId, eventId: nextEventId },
    ),
  ]);

  await expect(page.getByRole('article')).toBeVisible();
  await expect(draft).toHaveValue('작성 중인 댓글');
  await page.getByRole('button', { name: '뒤로가기 아이콘' }).click();
  await expect(page).toHaveURL('/');
});
