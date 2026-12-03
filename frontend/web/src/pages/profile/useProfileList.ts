import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiRequest } from '../../shared/api';
import { ProfileUnavailableError, type ProfileListPage } from './profileApi';
import { PROFILE_PAGE_COPY } from './copy';

type LoadPage<T> = (
  cursor: string | null,
  signal: AbortSignal,
) => Promise<ProfileListPage<T>>;

interface ProfileListState<T> {
  readonly request: ApiRequest<ProfileListPage<T>>;
  readonly pending: boolean;
  readonly loadMoreFailed: boolean;
  readonly loadMore: () => Promise<void>;
  readonly retry: () => Promise<void>;
}

const useProfileList = <T extends { readonly id: string }>(
  loadPage: LoadPage<T>,
): ProfileListState<T> => {
  const [request, setRequest] = useState<ApiRequest<ProfileListPage<T>>>({
    status: 'loading',
  });
  const [pending, setPending] = useState(true);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const reader = useRef<AbortController | null>(null);

  const load = useCallback(
    async (cursor: string | null): Promise<void> => {
      if (reader.current !== null) return;
      const controller = new AbortController();
      reader.current = controller;
      setPending(true);
      setLoadMoreFailed(false);
      if (cursor === null) setRequest({ status: 'loading' });
      try {
        const data = await loadPage(cursor, controller.signal);
        if (controller.signal.aborted) return;
        setRequest((previous): ApiRequest<ProfileListPage<T>> => {
          if (cursor === null || previous.status !== 'success') {
            return { status: 'success', data };
          }
          const seen = new Set(
            previous.data.items.map((item): string => item.id),
          );
          return {
            status: 'success',
            data: {
              ...data,
              items: [
                ...previous.data.items,
                ...data.items.filter((item): boolean => !seen.has(item.id)),
              ],
            },
          };
        });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        if (cursor !== null && !(error instanceof ProfileUnavailableError)) {
          setLoadMoreFailed(true);
        } else {
          setRequest({
            status: 'error',
            error:
              error instanceof Error
                ? error
                : new Error(PROFILE_PAGE_COPY.listError),
          });
        }
      } finally {
        if (reader.current === controller) {
          reader.current = null;
          setPending(false);
        }
      }
    },
    [loadPage],
  );

  useEffect((): (() => void) => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(null);
    return (): void => {
      reader.current?.abort();
      reader.current = null;
    };
  }, [load]);

  return {
    request,
    pending,
    loadMoreFailed,
    loadMore: async (): Promise<void> => {
      if (request.status === 'success' && request.data.nextCursor !== null) {
        await load(request.data.nextCursor);
      }
    },
    retry: (): Promise<void> => load(null),
  };
};

export default useProfileList;
