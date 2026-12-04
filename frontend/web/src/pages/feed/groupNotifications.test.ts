import { describe, expect, it } from '@jest/globals';
import type { Notification } from '../../domain/notifications/notifications';
import { groupNotifications } from './groupNotifications';

const now = new Date(2026, 11, 4, 15, 0);

const notification = (
  id: string,
  createdAt: Date,
  read: boolean,
): Notification => ({
  id,
  type: 'COMMENT',
  feedId: 'feed-1',
  actor: null,
  message: '탈퇴한 회원이 댓글을 남겼습니다.',
  createdAt: createdAt.toISOString(),
  read,
});

const summarize = (items: readonly Notification[]) =>
  groupNotifications(items, now).map(
    (group): { title: string; ids: string[] } => ({
      title: group.title,
      ids: group.items.map((item): string => item.id),
    }),
  );

describe('알림 목록 구역 나누기', (): void => {
  it('안 읽은 알림을 맨 위에 모으고 읽은 알림은 오늘, 이번 주, 이전으로 나눈다', (): void => {
    expect(
      summarize([
        notification('today-read', new Date(2026, 11, 4, 14, 0), true),
        notification('today-new', new Date(2026, 11, 4, 13, 0), false),
        notification('yesterday', new Date(2026, 11, 3, 23, 0), true),
        notification('old-new', new Date(2026, 10, 1), false),
        notification('six-days', new Date(2026, 10, 28, 16, 0), true),
        notification('eight-days', new Date(2026, 10, 26), true),
      ]),
    ).toEqual([
      { title: '새로운 알림', ids: ['today-new', 'old-new'] },
      { title: '오늘', ids: ['today-read'] },
      { title: '이번 주', ids: ['yesterday', 'six-days'] },
      { title: '이전', ids: ['eight-days'] },
    ]);
  });

  it('알림이 없는 구역은 만들지 않는다', (): void => {
    expect(
      summarize([notification('only', new Date(2026, 11, 4, 9, 0), true)]),
    ).toEqual([{ title: '오늘', ids: ['only'] }]);
  });
});
