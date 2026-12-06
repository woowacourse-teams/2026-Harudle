import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeedListResponse } from '../../domain/feeds/feedList';
import { appendFeedPage } from '../../domain/feeds/feedListUpdates';
import {
  getUserFeedsCache,
  setUserFeedsCache,
} from '../../domain/feeds/userFeedsCache';
import type { ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { getUserFeeds } from './profileApi';

export interface UserFeedsState {
  readonly request: ApiRequest<FeedListResponse>;
  readonly loadMoreRequest: ApiRequest<void>;
  readonly execute: () => Promise<void>;
  readonly loadMore: () => Promise<void>;
}

// 프로필 그리드가 3열이라 마지막 줄이 비지 않도록 3의 배수로 가져온다.
const USER_FEED_SIZE = 48;

const useUserFeeds = (userId: string): UserFeedsState => {
  const [request, setRequest] = useState<ApiRequest<FeedListResponse>>(
    (): ApiRequest<FeedListResponse> => {
      const cached = getUserFeedsCache();

      return cached?.userId === userId
        ? { status: 'success', data: cached.data }
        : { status: 'idle' };
    },
  );
  const [loadMoreRequest, setLoadMoreRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  const setFeedsStateAndCache = useCallback(
    (data: FeedListResponse): void => {
      setUserFeedsCache({ userId, data });
      setRequest({ status: 'success', data });
    },
    [userId],
  );

  const execute = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;

    setRequest({ status: 'loading' });
    setLoadMoreRequest({ status: 'idle' });

    try {
      const data = await getUserFeeds({
        userId,
        size: USER_FEED_SIZE,
        signal,
      });
      if (signal.aborted) return;

      setFeedsStateAndCache(data);
    } catch (error: unknown) {
      if (signal.aborted) return;
      setRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.USER_FEEDS_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [userId, setFeedsStateAndCache]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (request.status !== 'success' || !request.data.nextCursor) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;
    setLoadMoreRequest({ status: 'loading' });

    try {
      const data = await getUserFeeds({
        userId,
        cursor: request.data.nextCursor,
        size: USER_FEED_SIZE,
        signal,
      });
      if (signal.aborted) return;

      // 요청 중에 작성·삭제로 캐시가 비워졌다면 오래된 목록에 이어 붙이지 않는다.
      const cached = getUserFeedsCache();
      if (cached?.userId !== userId) return;
      setFeedsStateAndCache(appendFeedPage(cached.data, data));
      setLoadMoreRequest({ status: 'success', data: undefined });
    } catch (error: unknown) {
      if (signal.aborted) return;
      setLoadMoreRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.USER_FEEDS_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [request, userId, setFeedsStateAndCache]);

  useEffect(() => {
    if (getUserFeedsCache()?.userId !== userId) {
      setUserFeedsCache(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void execute();
    }

    return (): void => abortControllerRef.current?.abort();
  }, [execute, userId]);

  return { request, loadMoreRequest, execute, loadMore };
};

export default useUserFeeds;
