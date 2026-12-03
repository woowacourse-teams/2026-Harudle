import { describe, expect, it } from '@jest/globals';
import { getSearchDepth, toNextSearchState } from './searchHistory';

describe('검색 기록 state', (): void => {
  it.each([null, undefined, {}, { searchDepth: -1 }, { searchDepth: 1.5 }])(
    '쌓은 기록 수가 올바르지 않은 %p는 0으로 본다',
    (state): void => {
      expect(getSearchDepth(state)).toBe(0);
    },
  );

  it('들어온 경로는 이어받고 쌓은 기록 수만 하나 늘린다', (): void => {
    expect(toNextSearchState({ searchEntry: 'tab', searchDepth: 1 })).toEqual({
      searchEntry: 'tab',
      searchDepth: 2,
    });
    expect(toNextSearchState(null)).toEqual({ searchDepth: 1 });
  });
});
