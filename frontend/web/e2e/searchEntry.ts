import type { Page } from '@playwright/test';

/** 검색 진입점 실험 그룹. header는 A안, tab은 B안, pending은 플래그가 아직 안 온 상태다. */
export type SearchEntryGroup = 'header' | 'tab' | 'pending';

/**
 * PostHog가 꺼진 환경에서 앱이 읽는 실험 그룹을 페이지를 열기 전에 정한다.
 * 값을 넣지 않으면 앱은 A안(header)으로 본다.
 */
export const setSearchEntryGroup = async (
  page: Page,
  group: SearchEntryGroup,
): Promise<void> => {
  await page.addInitScript((value: SearchEntryGroup): void => {
    Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: value });
  }, group);
};
