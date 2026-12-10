import { isRecord } from '../../shared/utils';

// 검색 화면 안에서 검색어를 제출해 쌓은 기록 수다. 화면의 뒤로 가기 버튼이 이만큼 한 번에 돌아간다.
export const getSearchDepth = (state: unknown): number => {
  return isRecord(state) &&
    typeof state.searchDepth === 'number' &&
    Number.isInteger(state.searchDepth) &&
    state.searchDepth > 0
    ? state.searchDepth
    : 0;
};

// 들어온 경로(fromFeed, searchEntry)는 이어받고 쌓은 기록 수만 하나 늘린다.
export const toNextSearchState = (state: unknown): Record<string, unknown> => {
  return {
    ...(isRecord(state) ? state : {}),
    searchDepth: getSearchDepth(state) + 1,
  };
};
