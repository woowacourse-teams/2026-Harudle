import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getFeedSearch,
  type FeedSearchResponse,
} from '../../domain/feeds/feedSearch';
import type { ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';

export interface FeedSearchState {
  readonly request: ApiRequest<FeedSearchResponse>;
  readonly retry: () => Promise<void>;
}

interface FeedSearchCache {
  readonly q: string;
  readonly data: FeedSearchResponse;
}

// 피드 상세에서 돌아와 화면이 다시 열려도 마지막 검색 결과를 다시 요청하지 않는다.
let feedSearchCache: FeedSearchCache | null = null;

const useFeedSearch = (q: string): FeedSearchState => {
  const [request, setRequest] = useState<ApiRequest<FeedSearchResponse>>(
    (): ApiRequest<FeedSearchResponse> =>
      feedSearchCache === null || feedSearchCache.q !== q
        ? { status: 'idle' }
        : { status: 'success', data: feedSearchCache.data },
  );

  const abortControllerRef = useRef<AbortController | null>(null);

  const execute = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;

    setRequest({ status: 'loading' });

    try {
      const data = await getFeedSearch({ q, signal });
      if (signal.aborted) return;

      feedSearchCache = { q, data };
      setRequest({ status: 'success', data });
    } catch (error: unknown) {
      if (signal.aborted) return;
      setRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(ERROR_MESSAGES.FEED_SEARCH_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [q]);

  useEffect(() => {
    if (q === '') {
      feedSearchCache = null;
      abortControllerRef.current?.abort();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRequest({ status: 'idle' });
    } else if (feedSearchCache?.q !== q) {
      feedSearchCache = null;
      void execute();
    }

    return (): void => abortControllerRef.current?.abort();
  }, [execute, q]);

  return {
    request,
    retry: execute,
  };
};

export default useFeedSearch;
