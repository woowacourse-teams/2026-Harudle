import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import {
  getRelationships,
  type CursorPage,
  type ProfileMember,
  type RelationshipList,
} from './profileApi';

type RelationshipPage = CursorPage<ProfileMember>;

export interface UserRelationshipsState {
  readonly request: ApiRequest<RelationshipPage>;
  readonly loadMoreRequest: ApiRequest<void>;
  readonly execute: () => Promise<void>;
  readonly loadMore: () => Promise<void>;
}

const RELATIONSHIP_SIZE = 20;

const useUserRelationships = (
  userId: string,
  list: RelationshipList,
): UserRelationshipsState => {
  const [request, setRequest] = useState<ApiRequest<RelationshipPage>>({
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
      const data = await getRelationships({
        userId,
        list,
        size: RELATIONSHIP_SIZE,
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
            : new Error(ERROR_MESSAGES.RELATIONSHIPS_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [userId, list]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (request.status !== 'success' || !request.data.nextCursor) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;
    setLoadMoreRequest({ status: 'loading' });

    try {
      const data = await getRelationships({
        userId,
        list,
        cursor: request.data.nextCursor,
        size: RELATIONSHIP_SIZE,
        signal,
      });
      if (signal.aborted) return;

      setRequest((previous): ApiRequest<RelationshipPage> =>
        previous.status === 'success'
          ? {
              status: 'success',
              data: {
                items: [...previous.data.items, ...data.items],
                nextCursor: data.nextCursor,
                hasNext: data.hasNext,
              },
            }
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
            : new Error(ERROR_MESSAGES.RELATIONSHIPS_FETCH_FAILED),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [request, userId, list]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void execute();

    return (): void => abortControllerRef.current?.abort();
  }, [execute]);

  return { request, loadMoreRequest, execute, loadMore };
};

export default useUserRelationships;
