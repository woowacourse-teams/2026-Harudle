import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeedListResponse } from '../../domain/feeds/feedList';
import { appendFeedPage } from '../../domain/feeds/feedListUpdates';
import type { ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { getUserFeeds } from './profileApi';

export interface UserFeedsState {
  readonly request: ApiRequest<FeedListResponse>;
  readonly loadMoreRequest: ApiRequest<void>;
  readonly execute: () => Promise<void>;
  readonly loadMore: () => Promise<void>;
}

const USER_FEED_SIZE = 20;

const useUserFeeds = (userId: string): UserFeedsState => {
  const [request, setRequest] = useState<ApiRequest<FeedListResponse>>({
    status: 'idle',
  });
  const [loadMoreRequest, setLoadMoreRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });

  const abortControllerRef = useRef<AbortController | null>(null);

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

      setRequest({ status: 'success', data });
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
  }, [userId]);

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

      setRequest((previous): ApiRequest<FeedListResponse> =>
        previous.status === 'success'
          ? { status: 'success', data: appendFeedPage(previous.data, data) }
          : previous,
      );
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
  }, [request, userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void execute();

    return (): void => abortControllerRef.current?.abort();
  }, [execute]);

  return { request, loadMoreRequest, execute, loadMore };
};

export default useUserFeeds;
