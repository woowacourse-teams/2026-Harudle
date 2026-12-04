import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  getNotifications,
  markAllNotificationsRead,
  type NotificationsResponse,
} from '../../domain/notifications/notifications';
import useNotifications from './useNotifications';

jest.mock('../../domain/notifications/notifications', () => ({
  getNotifications: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));

const item = {
  id: 'notification-1',
  type: 'COMMENT',
  feedId: 'feed-1',
  actor: null,
  message: '탈퇴한 회원이 댓글을 남겼습니다.',
  createdAt: '2026-10-29T00:00:00Z',
  read: false,
} as const;
const page: NotificationsResponse = {
  items: [item],
  nextCursor: null,
  hasNext: false,
  unreadCount: 1,
};

beforeEach((): void => {
  jest.mocked(getNotifications).mockReset().mockResolvedValue(page);
  jest
    .mocked(markAllNotificationsRead)
    .mockReset()
    .mockResolvedValue(undefined);
});

describe('알림 목록과 읽음 처리', (): void => {
  it('전체 읽기에 성공하면 미읽음 수만 0으로 바꾸고 항목의 읽음 여부는 유지한다', async (): Promise<void> => {
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    let reading: Promise<void> = Promise.resolve();
    act((): void => {
      reading = result.current.markAllRead();
    });
    expect(result.current.readAllRequest.status).toBe('loading');
    await act(async (): Promise<void> => {
      await reading;
    });
    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(result.current.readAllRequest.status).toBe('success');
    expect(result.current.request).toEqual({
      status: 'success',
      data: { ...page, unreadCount: 0 },
    });
  });

  it('전체 읽기에 실패하면 목록과 미읽음 수를 유지하고 오류 상태로 바꾼다', async (): Promise<void> => {
    jest
      .mocked(markAllNotificationsRead)
      .mockRejectedValueOnce(new Error('전체 읽기 실패'));
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    await act(async (): Promise<void> => {
      await result.current.markAllRead();
    });
    expect(result.current.readAllRequest).toMatchObject({
      status: 'error',
      error: new Error('전체 읽기 실패'),
    });
    expect(result.current.request).toEqual({ status: 'success', data: page });
  });

  it('다시 조회하면 진행 중인 이전 조회를 취소하고 늦게 온 이전 응답을 반영하지 않는다', async (): Promise<void> => {
    let finishPrevious: (data: NotificationsResponse) => void = (): void =>
      undefined;
    jest.mocked(getNotifications).mockImplementationOnce(
      (): Promise<NotificationsResponse> =>
        new Promise((resolve): void => {
          finishPrevious = resolve;
        }),
    );
    const { result } = renderHook(useNotifications);
    const previousSignal =
      jest.mocked(getNotifications).mock.calls[0][0]?.signal;
    expect(previousSignal?.aborted).toBe(false);

    await act(async (): Promise<void> => {
      await result.current.execute();
    });
    expect(previousSignal?.aborted).toBe(true);
    expect(result.current.request).toMatchObject({ data: page });

    await act(async (): Promise<void> => {
      finishPrevious({ ...page, items: [], unreadCount: 0 });
    });
    expect(result.current.request).toMatchObject({ data: page });
  });

  it('화면을 떠나면 진행 중인 조회를 취소한다', (): void => {
    jest
      .mocked(getNotifications)
      .mockImplementationOnce(
        (): Promise<NotificationsResponse> =>
          new Promise((): void => undefined),
      );
    const { unmount } = renderHook(useNotifications);
    const signal = jest.mocked(getNotifications).mock.calls[0][0]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('재조회 중에는 목록을 비우고 성공하면 새 목록으로, 실패하면 오류로 바꾼다', async (): Promise<void> => {
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    let finish: (data: NotificationsResponse) => void = (): void => undefined;
    jest.mocked(getNotifications).mockImplementationOnce(
      (): Promise<NotificationsResponse> =>
        new Promise((resolve): void => {
          finish = resolve;
        }),
    );
    let refreshing: Promise<NotificationsResponse | null> =
      Promise.resolve(null);
    act((): void => {
      refreshing = result.current.execute();
    });
    expect(result.current.request).toEqual({ status: 'loading' });
    const updated = { ...page, items: [{ ...item, message: '새 알림 문구' }] };
    await act(async (): Promise<void> => {
      finish(updated);
      await refreshing;
    });
    expect(result.current.request).toEqual({
      status: 'success',
      data: updated,
    });
    jest
      .mocked(getNotifications)
      .mockRejectedValueOnce(new Error('재조회 실패'));
    await act(async (): Promise<void> => {
      await expect(result.current.execute()).resolves.toBeNull();
    });
    expect(result.current.request).toMatchObject({
      status: 'error',
      error: new Error('재조회 실패'),
    });
  });

  it('추가 조회가 실패하면 기존 목록과 커서를 유지하고 같은 페이지를 재시도한다', async (): Promise<void> => {
    jest
      .mocked(getNotifications)
      .mockResolvedValueOnce({ ...page, hasNext: true, nextCursor: 'next' });
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    jest
      .mocked(getNotifications)
      .mockRejectedValueOnce(new Error('추가 조회 실패'));
    await act(async (): Promise<void> => {
      await result.current.loadMore();
    });
    expect(result.current.loadMoreRequest.status).toBe('error');
    expect(result.current.request).toMatchObject({
      data: { items: [{ id: item.id }], nextCursor: 'next' },
    });
    await act(async (): Promise<void> => {
      await result.current.loadMore();
    });
    expect(getNotifications).toHaveBeenLastCalledWith({
      size: 20,
      cursor: 'next',
      signal: expect.any(AbortSignal),
    });
    expect(result.current.loadMoreRequest.status).toBe('success');
  });

  it('추가 조회가 반환한 전체 미읽음 수를 반영한다', async (): Promise<void> => {
    jest.mocked(getNotifications).mockResolvedValueOnce({
      ...page,
      items: [{ ...item, read: true }],
      unreadCount: 0,
      hasNext: true,
      nextCursor: 'next',
    });
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    jest.mocked(getNotifications).mockResolvedValueOnce({
      ...page,
      items: [{ ...item, id: 'second', read: true }],
      unreadCount: 1,
    });
    await act(async (): Promise<void> => {
      await result.current.loadMore();
    });
    expect(result.current.request).toMatchObject({
      data: { items: [{ read: true }, { read: true }], unreadCount: 1 },
    });
  });
});
