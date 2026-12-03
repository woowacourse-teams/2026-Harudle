import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react';
import type { NavigateOptions, To } from 'react-router';
import { SEARCH_QUERY_KEY } from './constants';
import useSearchInput from './useSearchInput';

const mockNavigate = jest.fn<(to: To, options?: NavigateOptions) => void>();
let mockLocationState: unknown = null;

jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ state: mockLocationState }),
}));

beforeEach((): void => {
  mockNavigate.mockReset();
  mockLocationState = null;
});

// 방문 기록에 새로 쌓인 주소만 모은다.
const pushedUrls = (): To[] =>
  mockNavigate.mock.calls
    .filter(([, options]): boolean => options?.replace !== true)
    .map(([to]): To => to);

interface PushedSearch {
  readonly pathname: string;
  readonly q: string | null;
}

// 주소 표기(%20, +)가 아니라 주소에서 읽어낸 경로와 검색어 값을 비교한다.
const toPushedSearch = (url: To): PushedSearch => {
  const { pathname, searchParams } = new URL(
    typeof url === 'string' ? url : `${url.pathname ?? ''}${url.search ?? ''}`,
    'http://localhost',
  );
  return { pathname, q: searchParams.get(SEARCH_QUERY_KEY) };
};

const pushedSearches = (): PushedSearch[] => pushedUrls().map(toPushedSearch);

// 검색 화면은 URL의 검색어를 앞뒤 공백 없이 읽어 훅에 넘긴다.
const queryOf = (url: To): string => toPushedSearch(url).q?.trim() ?? '';

const renderSearchInput = (q: string) =>
  renderHook(({ q: query }: { q: string }) => useSearchInput(query), {
    initialProps: { q },
  });

describe('검색 입력값과 URL 검색어', (): void => {
  it('URL의 검색어로 입력값을 시작한다', (): void => {
    const { result } = renderSearchInput('고양이');

    expect(result.current.value).toBe('고양이');
  });

  it('입력하면 값이 바뀌고 지우면 빈 값이 된다', (): void => {
    const { result } = renderSearchInput('');

    act((): void => result.current.change('강아지'));
    expect(result.current.value).toBe('강아지');

    act((): void => result.current.clear());
    expect(result.current.value).toBe('');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('제출하면 검색어를 URL에 새 방문 기록으로 넣고 입력값을 유지한다', (): void => {
    const { result, rerender } = renderSearchInput('');

    act((): void => result.current.change('고양이'));
    act((): void => result.current.submit(result.current.value));
    const [url] = pushedUrls();
    rerender({ q: queryOf(url) });

    expect(pushedSearches()).toEqual([{ pathname: '/search', q: '고양이' }]);
    expect(result.current.value).toBe('고양이');
  });

  it('추천 검색어처럼 입력값과 다른 검색어를 제출하면 입력값이 그 검색어로 바뀐다', (): void => {
    const { result, rerender } = renderSearchInput('고양이');

    act((): void => result.current.change('입력 중'));
    act((): void => result.current.submit('바다'));
    const [url] = pushedUrls();
    rerender({ q: queryOf(url) });

    expect(pushedSearches()).toEqual([{ pathname: '/search', q: '바다' }]);
    expect(result.current.value).toBe('바다');
  });

  it('띄어쓰기가 있는 검색어도 그대로 URL 검색어로 넣는다', (): void => {
    const { result } = renderSearchInput('');

    act((): void => result.current.submit('비 오는 날'));

    expect(pushedSearches()).toEqual([
      { pathname: '/search', q: '비 오는 날' },
    ]);
  });

  it('제출하면 들어온 경로를 이어받고 쌓은 검색 기록 수를 하나 늘린다', (): void => {
    mockLocationState = { fromFeed: true, searchDepth: 1 };
    const { result } = renderSearchInput('고양이');

    act((): void => result.current.submit('바다'));

    expect(mockNavigate.mock.calls[0]?.[1]?.state).toEqual({
      fromFeed: true,
      searchDepth: 2,
    });
  });

  it.each(['', '   '])(
    '검색어가 "%s"처럼 비어 있으면 제출해도 URL을 바꾸지 않는다',
    (query): void => {
      const { result } = renderSearchInput('');

      act((): void => result.current.change(query));
      act((): void => result.current.submit(result.current.value));

      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );

  it('입력 중에 URL 검색어가 그대로면 입력값을 덮어쓰지 않는다', (): void => {
    const { result, rerender } = renderSearchInput('고양이');

    act((): void => result.current.change('강아'));
    rerender({ q: '고양이' });

    expect(result.current.value).toBe('강아');
  });

  it('뒤로 가거나 앞으로 가서 URL 검색어가 바뀌면 입력 중이던 값 대신 그 검색어를 보여준다', (): void => {
    const { result, rerender } = renderSearchInput('');
    act((): void => result.current.submit('고양이'));
    rerender({ q: '고양이' });
    act((): void => result.current.submit('바다'));
    rerender({ q: '바다' });

    act((): void => result.current.change('입력 중'));
    rerender({ q: '고양이' });
    expect(result.current.value).toBe('고양이');

    rerender({ q: '' });
    expect(result.current.value).toBe('');

    rerender({ q: '바다' });
    expect(result.current.value).toBe('바다');
  });
});
