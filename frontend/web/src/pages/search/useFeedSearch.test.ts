import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  getFeedSearch,
  type FeedSearchRequest,
  type FeedSearchResponse,
} from '../../domain/feeds/feedSearch';
import useFeedSearch from './useFeedSearch';

jest.mock('../../domain/feeds/feedSearch', () => ({
  getFeedSearch: jest.fn(),
}));

interface PendingSearch {
  readonly resolve: (data: FeedSearchResponse) => void;
  readonly reject: (error: unknown) => void;
}

// 검색 결과는 마지막 결과를 모듈에 보관하므로 테스트마다 다른 검색어를 쓴다.
const responseFor = (q: string): FeedSearchResponse => ({
  items: [],
  nextCursor: `${q}-cursor`,
  hasNext: false,
});

const searchRequests = (): FeedSearchRequest[] =>
  jest.mocked(getFeedSearch).mock.calls.map(([request]) => request);

// 요청마다 응답 시점을 테스트가 정한다. 취소되어도 응답은 늦게 도착할 수 있다.
const respondManually = (): Map<string, PendingSearch> => {
  const pending = new Map<string, PendingSearch>();
  jest.mocked(getFeedSearch).mockImplementation(
    ({ q }): Promise<FeedSearchResponse> =>
      new Promise((resolve, reject): void => {
        pending.set(q, { resolve, reject });
      }),
  );
  return pending;
};

const renderFeedSearch = (q: string) =>
  renderHook(({ q: query }: { q: string }) => useFeedSearch(query), {
    initialProps: { q },
  });

beforeEach((): void => {
  jest
    .mocked(getFeedSearch)
    .mockReset()
    .mockImplementation(({ q }): Promise<FeedSearchResponse> =>
      Promise.resolve(responseFor(q)),
    );
});

describe('피드 검색 요청 상태', (): void => {
  it('검색어가 비어 있으면 요청하지 않고 대기 상태로 둔다', (): void => {
    const { result } = renderFeedSearch('');

    expect(result.current.request).toEqual({ status: 'idle' });
    expect(getFeedSearch).not.toHaveBeenCalled();
  });

  it('검색어가 있으면 그 검색어로 요청하고 로딩 뒤에 결과를 보여준다', async (): Promise<void> => {
    const pending = respondManually();
    const { result } = renderFeedSearch('고양이');

    expect(result.current.request).toEqual({ status: 'loading' });
    expect(searchRequests()).toEqual([
      expect.objectContaining({ q: '고양이' }),
    ]);

    await act(async (): Promise<void> => {
      pending.get('고양이')?.resolve(responseFor('고양이'));
    });

    expect(result.current.request).toEqual({
      status: 'success',
      data: responseFor('고양이'),
    });
  });

  it('요청이 실패하면 던진 오류를 그대로 담는다', async (): Promise<void> => {
    const error = new Error('검색 실패');
    jest.mocked(getFeedSearch).mockRejectedValueOnce(error);

    const { result } = renderFeedSearch('강아지');

    await waitFor((): void =>
      expect(result.current.request).toEqual({ status: 'error', error }),
    );
  });

  it('다시 시도하면 같은 검색어로 다시 요청하고 성공하면 결과를 보여준다', async (): Promise<void> => {
    jest.mocked(getFeedSearch).mockRejectedValueOnce(new Error('검색 실패'));
    const { result } = renderFeedSearch('지하철');
    await waitFor((): void =>
      expect(result.current.request.status).toBe('error'),
    );

    await act(async (): Promise<void> => {
      await result.current.retry();
    });

    expect(searchRequests().map(({ q }) => q)).toEqual(['지하철', '지하철']);
    expect(result.current.request).toEqual({
      status: 'success',
      data: responseFor('지하철'),
    });
  });

  it('검색어가 바뀌면 이전 요청을 취소하고 늦게 도착한 이전 결과로 덮어쓰지 않는다', async (): Promise<void> => {
    const pending = respondManually();
    const { result, rerender } = renderFeedSearch('카페');

    rerender({ q: '퇴근길' });
    const [previous, latest] = searchRequests();
    expect(previous).toMatchObject({ q: '카페' });
    expect(previous.signal?.aborted).toBe(true);
    expect(latest).toMatchObject({ q: '퇴근길' });
    expect(latest.signal?.aborted).toBe(false);

    await act(async (): Promise<void> => {
      pending.get('카페')?.resolve(responseFor('카페'));
    });
    expect(result.current.request).toEqual({ status: 'loading' });

    await act(async (): Promise<void> => {
      pending.get('퇴근길')?.resolve(responseFor('퇴근길'));
    });
    expect(result.current.request).toEqual({
      status: 'success',
      data: responseFor('퇴근길'),
    });
  });

  it('취소된 이전 요청이 실패로 끝나도 새 검색 결과를 오류로 바꾸지 않는다', async (): Promise<void> => {
    const pending = respondManually();
    const { result, rerender } = renderFeedSearch('야근');
    rerender({ q: '생일' });

    await act(async (): Promise<void> => {
      pending.get('생일')?.resolve(responseFor('생일'));
    });
    await act(async (): Promise<void> => {
      pending
        .get('야근')
        ?.reject(new DOMException('요청이 취소되었습니다.', 'AbortError'));
    });

    expect(result.current.request).toEqual({
      status: 'success',
      data: responseFor('생일'),
    });
  });

  it('검색어가 비면 진행 중인 요청을 취소하고 그 결과를 보여주지 않는다', async (): Promise<void> => {
    const pending = respondManually();
    const { result, rerender } = renderFeedSearch('여행');

    rerender({ q: '' });
    expect(result.current.request).toEqual({ status: 'idle' });
    expect(searchRequests()[0].signal?.aborted).toBe(true);

    await act(async (): Promise<void> => {
      pending.get('여행')?.resolve(responseFor('여행'));
    });
    expect(result.current.request).toEqual({ status: 'idle' });
  });

  it('같은 검색어로 화면을 다시 열면 요청 없이 이전 결과를 보여준다', async (): Promise<void> => {
    const first = renderFeedSearch('눈 오는 날');
    await waitFor((): void =>
      expect(first.result.current.request.status).toBe('success'),
    );
    first.unmount();

    const { result } = renderFeedSearch('눈 오는 날');

    expect(result.current.request).toEqual({
      status: 'success',
      data: responseFor('눈 오는 날'),
    });
    expect(getFeedSearch).toHaveBeenCalledTimes(1);
  });

  it('다른 검색어로 화면을 다시 열면 이전 결과 대신 새로 요청한다', async (): Promise<void> => {
    const first = renderFeedSearch('운동');
    await waitFor((): void =>
      expect(first.result.current.request.status).toBe('success'),
    );
    first.unmount();

    const { result } = renderFeedSearch('월요병');

    await waitFor((): void =>
      expect(result.current.request).toEqual({
        status: 'success',
        data: responseFor('월요병'),
      }),
    );
    expect(searchRequests().map(({ q }) => q)).toEqual(['운동', '월요병']);
  });
});
