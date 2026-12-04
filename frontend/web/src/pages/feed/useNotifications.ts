import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getNotifications,
  markAllNotificationsRead,
  type NotificationsResponse,
} from '../../domain/notifications/notifications';
import type { ApiRequest } from '../../shared/api';
import { FEED_COPY } from './copy';

export interface NotificationsState {
  readonly request: ApiRequest<NotificationsResponse>;
  readonly loadMoreRequest: ApiRequest<void>;
  readonly execute: () => Promise<NotificationsResponse | null>;
  readonly loadMore: () => Promise<void>;
  readonly readAllRequest: ApiRequest<void>;
  readonly markAllRead: () => Promise<void>;
}

const NOTIFICATION_SIZE = 20;

const useNotifications = (): NotificationsState => {
  const [request, setRequest] = useState<ApiRequest<NotificationsResponse>>({
    status: 'idle',
  });
  const [loadMoreRequest, setLoadMoreRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });
  const [readAllRequest, setReadAllRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });
  const abortControllerRef = useRef<AbortController | null>(null);

  const execute =
    useCallback(async (): Promise<NotificationsResponse | null> => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const { signal } = controller;
      setRequest({ status: 'loading' });
      setLoadMoreRequest({ status: 'idle' });
      try {
        const data = await getNotifications({
          size: NOTIFICATION_SIZE,
          signal,
        });
        if (signal.aborted) return null;
        setRequest({ status: 'success', data });
        return data;
      } catch (error: unknown) {
        if (signal.aborted) return null;
        setRequest({
          status: 'error',
          error:
            error instanceof Error
              ? error
              : new Error(FEED_COPY.notificationsLoadError),
        });
        return null;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    }, []);

  const loadMore = useCallback(async (): Promise<void> => {
    if (request.status !== 'success' || !request.data.nextCursor) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;
    setLoadMoreRequest({ status: 'loading' });

    try {
      const data = await getNotifications({
        size: NOTIFICATION_SIZE,
        cursor: request.data.nextCursor,
        signal,
      });
      if (signal.aborted) return;
      setRequest((previous): ApiRequest<NotificationsResponse> =>
        previous.status !== 'success'
          ? previous
          : {
              status: 'success',
              data: {
                ...previous.data,
                items: [...previous.data.items, ...data.items],
                unreadCount: data.unreadCount,
                nextCursor: data.nextCursor,
                hasNext: data.hasNext,
              },
            },
      );
      setLoadMoreRequest({ status: 'success', data: undefined });
    } catch (error: unknown) {
      if (signal.aborted) return;
      setLoadMoreRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(FEED_COPY.notificationsLoadError),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [request]);

  // 서버에서 이미 처리했을 수 있어 전체 읽기는 취소하지 않는다.
  // 화면의 항목은 새 알림 구역에 남기고 미읽음 수만 0으로 바꾼다.
  const markAllRead = useCallback(async (): Promise<void> => {
    setReadAllRequest({ status: 'loading' });
    try {
      await markAllNotificationsRead();
      setRequest((previous): ApiRequest<NotificationsResponse> =>
        previous.status !== 'success'
          ? previous
          : {
              status: 'success',
              data: { ...previous.data, unreadCount: 0 },
            },
      );
      setReadAllRequest({ status: 'success', data: undefined });
    } catch (error: unknown) {
      setReadAllRequest({
        status: 'error',
        error:
          error instanceof Error
            ? error
            : new Error(FEED_COPY.notificationsReadError),
      });
    }
  }, []);

  useEffect((): (() => void) => {
    // 피드에 들어오면 배지에 쓸 첫 페이지를 조회하고, 떠날 때 진행 중인 요청을 취소한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void execute();
    return (): void => abortControllerRef.current?.abort();
  }, [execute]);

  return {
    request,
    loadMoreRequest,
    execute,
    loadMore,
    readAllRequest,
    markAllRead,
  };
};

export default useNotifications;
