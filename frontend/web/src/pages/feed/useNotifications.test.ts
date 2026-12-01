import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type NotificationsResponse,
} from '../../domain/notifications/notifications';
import useNotifications from './useNotifications';

jest.mock('../../domain/notifications/notifications', () => ({
  getNotifications: jest.fn(),
  markNotificationRead: jest.fn(),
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
  jest.mocked(markNotificationRead).mockReset().mockResolvedValue(undefined);
  jest
    .mocked(markAllNotificationsRead)
    .mockReset()
    .mockResolvedValue(undefined);
});

describe('알림 목록과 읽음 처리', (): void => {
  it('전체 읽기는 한 번만 요청하고 새로 도착한 미읽음 알림과 배지를 다시 조회한다', async (): Promise<void> => {
    jest.mocked(getNotifications).mockResolvedValueOnce({
      ...page,
      unreadCount: 24,
      hasNext: true,
      nextCursor: 'next',
    });
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    let finish: () => void = (): void => undefined;
    jest.mocked(markAllNotificationsRead).mockImplementationOnce(
      (): Promise<void> =>
        new Promise((resolve): void => {
          finish = resolve;
        }),
    );
    const updated: NotificationsResponse = {
      ...page,
      items: [
        { ...item, id: 'arrived-while-reading' },
        { ...item, read: true },
      ],
    };
    jest.mocked(getNotifications).mockResolvedValueOnce(updated);
    let reading = Promise.resolve();
    act((): void => {
      reading = result.current.markAllRead();
    });
    expect(result.current.isReadingAll).toBe(true);
    await act(async (): Promise<void> => {
      await result.current.markAllRead();
      await result.current.execute();
      await result.current.loadMore();
    });
    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(getNotifications).toHaveBeenCalledTimes(1);
    await act(async (): Promise<void> => {
      finish();
      await reading;
    });
    expect(result.current.request).toEqual({
      status: 'success',
      data: updated,
    });
    expect(markNotificationRead).not.toHaveBeenCalled();
    expect(result.current.isBusy).toBe(false);
  });

  it('전체 읽기 실패 시 목록과 미읽음 수를 보존하고 같은 동작을 재시도할 수 있다', async (): Promise<void> => {
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    jest
      .mocked(markAllNotificationsRead)
      .mockRejectedValueOnce(new Error('읽음 실패'));
    await act(async (): Promise<void> => {
      await expect(result.current.markAllRead()).rejects.toThrow();
    });
    expect(result.current.request).toEqual({ status: 'success', data: page });
    expect(result.current.isBusy).toBe(false);
    jest.mocked(getNotifications).mockResolvedValueOnce({
      ...page,
      unreadCount: 0,
      items: [{ ...item, read: true }],
    });
    await act(async (): Promise<void> => {
      await result.current.markAllRead();
    });
    expect(result.current.request).toMatchObject({
      data: { unreadCount: 0, items: [{ read: true }] },
    });
  });

  it('전체 읽기는 성공했으나 후속 조회가 실패하면 읽음 결과를 보존하고 조회만 재시도한다', async (): Promise<void> => {
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    jest.mocked(getNotifications).mockRejectedValueOnce(new Error('조회 실패'));
    await act(async (): Promise<void> => {
      await expect(result.current.markAllRead()).rejects.toThrow(
        '전체 읽기는 완료했어요.',
      );
    });
    expect(result.current.request).toMatchObject({
      data: { unreadCount: 0, items: [{ read: true }] },
    });
    await act(async (): Promise<void> => {
      await result.current.execute();
    });
    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(getNotifications).toHaveBeenCalledTimes(3);
  });

  it('재조회 중에도 기존 목록을 유지하고 성공하면 교체하며 실패하면 그대로 둔다', async (): Promise<void> => {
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
    expect(result.current.request).toEqual({ status: 'success', data: page });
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
    expect(result.current.request).toEqual({
      status: 'success',
      data: updated,
    });
  });

  it('최초 조회는 알림을 읽지 않고 읽음 성공 후 같은 목록의 미읽음 수만 갱신한다', async (): Promise<void> => {
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    expect(markNotificationRead).not.toHaveBeenCalled();
    await act(async (): Promise<void> => {
      await result.current.markRead(item);
    });
    expect(result.current.request).toMatchObject({
      status: 'success',
      data: { unreadCount: 0, items: [{ read: true }] },
    });
    expect(getNotifications).toHaveBeenCalledTimes(1);
  });

  it('읽음 처리 중에는 조회를 겹치지 않고 완료 후 다음 페이지를 불러온다', async (): Promise<void> => {
    jest.mocked(getNotifications).mockResolvedValueOnce({
      ...page,
      hasNext: true,
      nextCursor: 'next',
      unreadCount: 2,
    });
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    let finish: () => void = (): void => undefined;
    jest.mocked(markNotificationRead).mockImplementationOnce(
      (): Promise<void> =>
        new Promise((resolve): void => {
          finish = resolve;
        }),
    );
    let reading = Promise.resolve();
    act((): void => {
      reading = result.current.markRead(item);
    });
    jest
      .mocked(getNotifications)
      .mockResolvedValueOnce({ ...page, items: [{ ...item, id: 'second' }] });
    await act(async (): Promise<void> => {
      await result.current.loadMore();
    });
    expect(getNotifications).toHaveBeenCalledTimes(1);
    expect(result.current.isBusy).toBe(true);
    await act(async (): Promise<void> => {
      finish();
      await reading;
      await result.current.loadMore();
    });
    expect(result.current.loadMoreRequest.status).toBe('success');
    expect(result.current.request).toMatchObject({
      data: { items: [{ id: item.id }, { id: 'second' }], hasNext: false },
    });
    expect(result.current.request).toMatchObject({ data: { unreadCount: 1 } });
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

  it('단건 읽기가 실패하면 두 항목을 보존하고 재시도한 항목만 갱신한다', async (): Promise<void> => {
    const second = { ...item, id: 'second' };
    const twoItems = {
      ...page,
      unreadCount: 2,
      items: [item, second],
    };
    jest.mocked(getNotifications).mockResolvedValueOnce(twoItems);
    const { result } = renderHook(useNotifications);
    await waitFor((): void =>
      expect(result.current.request.status).toBe('success'),
    );
    jest
      .mocked(markNotificationRead)
      .mockRejectedValueOnce(new Error('단건 읽기 실패'));
    await act(async (): Promise<void> => {
      await expect(result.current.markRead(second)).rejects.toThrow();
    });
    expect(result.current.request).toEqual({
      status: 'success',
      data: twoItems,
    });
    await act(async (): Promise<void> => {
      await result.current.markRead(second);
      await result.current.markRead({ ...second, read: true });
    });
    expect(jest.mocked(markNotificationRead).mock.calls).toEqual([
      ['second'],
      ['second'],
    ]);
    expect(result.current.request).toMatchObject({
      data: { unreadCount: 1, items: [{ read: false }, { read: true }] },
    });
  });
});
