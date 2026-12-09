import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getFeedList,
  type Feed,
  type FeedListRequest,
  type FeedListResponse,
} from '../../domain/feeds/feedList';
import type { ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import type { FeedLikeResponse } from '../../domain/feeds/feedLike';
import { useAnalytics } from '../../posthog/useAnalytics';
import {
  getFeedListCache,
  setFeedListCache,
  type FeedListKey,
} from '../../domain/feeds/feedListCache';
import {
  appendFeedPage,
  updateFeedLike,
  removeFeed,
} from '../../domain/feeds/feedListUpdates';

export interface FeedListState {
  readonly request: ApiRequest<FeedListResponse>;
  readonly loadMoreRequest: ApiRequest<void>;
  readonly refreshRequest: ApiRequest<void>;
  readonly execute: () => Promise<void>;
  readonly loadMore: () => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly updateLike: (feedId: Feed['id'], like: FeedLikeResponse) => void;
  readonly removeFeedFromList: (feedId: Feed['id']) => void;
}

const FEED_SIZE = 20;

const useFeedList = ({
  categoryId,
  sort,
}: Pick<FeedListRequest, 'categoryId' | 'sort'>): FeedListState => {
  const { track } = useAnalytics();
  const key: FeedListKey = `category:${categoryId}&sort:${sort}`;
  const [request, setRequest] = useState<ApiRequest<FeedListResponse>>(
    (): ApiRequest<FeedListResponse> => {
      const cached = getFeedListCache();

      return cached === null || cached.key !== key
        ? { status: 'idle' }
        : { status: 'success', data: cached.data };
    },
  );

  const [loadMoreRequest, setLoadMoreRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });

  const [refreshRequest, setRefreshRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  const setFeedStateAndCache = useCallback(
    (data: FeedListResponse): void => {
      setFeedListCache({ key, data });
      setRequest({ status: 'success', data });
    },
    [key],
  );

  const updateFeedStateAndCache = useCallback(
    (update: (latest: FeedListResponse) => FeedListResponse): void => {
      const cached = getFeedListCache();
      if (cached?.key !== key) return;

      // 캐시로부터 항상 최신 값을 읽도록 해서
      // 여러 요청의 응답 순서가 바뀌어도 이전 데이터로 덮어씌워지는 것을 방지함
      const nextData = update(cached.data);
      setFeedStateAndCache(nextData);
    },
    [key, setFeedStateAndCache],
  );

  const execute = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;

    setRequest({ status: 'loading' });
    setLoadMoreRequest({ status: 'idle' });
    setRefreshRequest({ status: 'idle' });

    try {
      track('api_requested', {
        feature: 'feed',
        operation: 'feed_list',
        endpoint: '/feeds',
        method: 'GET',
        category_id: categoryId ?? null,
        sort: sort ?? 'LATEST',
        request_reason: 'first_page',
      });
      const data = await getFeedList({
        categoryId,
        sort,
        size: FEED_SIZE,
        signal,
      });
      if (signal.aborted) return;

      setFeedStateAndCache(data);
    } catch (error: unknown) {
      if (signal.aborted) return;
      setRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.FEED_LIST_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [categoryId, sort, track, setFeedStateAndCache]);

  const loadMore = useCallback(async (): Promise<void> => {
    // TODO: 타입 안정성 보강 hasNext, nextCursor
    if (request.status !== 'success' || !request.data.nextCursor) return;
    if (refreshRequest.status === 'loading') return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;
    setLoadMoreRequest({ status: 'loading' });

    try {
      track('api_requested', {
        feature: 'feed',
        operation: 'feed_list',
        endpoint: '/feeds',
        method: 'GET',
        category_id: categoryId ?? null,
        sort: sort ?? 'LATEST',
        request_reason: 'load_more',
      });
      const data = await getFeedList({
        categoryId,
        sort,
        cursor: request.data.nextCursor,
        size: FEED_SIZE,
        signal,
      });
      if (signal.aborted) return;

      if (getFeedListCache()?.key !== key) return;

      updateFeedStateAndCache((latest): FeedListResponse =>
        appendFeedPage(latest, data),
      );
      setLoadMoreRequest({ status: 'success', data: undefined });
    } catch (error: unknown) {
      if (signal.aborted) return;
      setLoadMoreRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.FEED_LIST_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [
    request,
    refreshRequest,
    categoryId,
    sort,
    key,
    track,
    updateFeedStateAndCache,
  ]);

  // 목록을 유지한 채 첫 페이지를 다시 받는다. 진행 중인 추가 조회는 취소한다.
  const refresh = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;

    setRefreshRequest({ status: 'loading' });
    setLoadMoreRequest({ status: 'idle' });

    try {
      track('api_requested', {
        feature: 'feed',
        operation: 'feed_list',
        endpoint: '/feeds',
        method: 'GET',
        category_id: categoryId ?? null,
        sort: sort ?? 'LATEST',
        request_reason: 'refresh',
      });
      const data = await getFeedList({
        categoryId,
        sort,
        size: FEED_SIZE,
        signal,
      });
      if (signal.aborted) return;

      setFeedStateAndCache(data);
      setRefreshRequest({ status: 'success', data: undefined });
    } catch (error: unknown) {
      if (signal.aborted) return;
      setRefreshRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.FEED_LIST_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [categoryId, sort, track, setFeedStateAndCache]);

  useEffect(() => {
    if (getFeedListCache()?.key !== key) {
      setFeedListCache(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void execute();
    }

    return (): void => abortControllerRef.current?.abort();
  }, [execute, key]);

  const updateLike = useCallback(
    (feedId: Feed['id'], like: FeedLikeResponse): void => {
      updateFeedStateAndCache((latest): FeedListResponse =>
        updateFeedLike(latest, feedId, like),
      );
    },
    [updateFeedStateAndCache],
  );

  const removeFeedFromList = useCallback(
    (feedId: Feed['id']): void => {
      updateFeedStateAndCache((latest): FeedListResponse =>
        removeFeed(latest, feedId),
      );
    },
    [updateFeedStateAndCache],
  );

  return {
    request,
    loadMoreRequest,
    refreshRequest,
    execute,
    loadMore,
    refresh,
    updateLike,
    removeFeedFromList,
  };
};

export default useFeedList;
