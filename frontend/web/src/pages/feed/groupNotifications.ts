import type { Notification } from '../../domain/notifications/notifications';
import { FEED_COPY } from './copy';

export interface NotificationGroup {
  readonly title: string;
  readonly items: readonly Notification[];
}

const WEEK_MS = 7 * 24 * 60 * 60_000;

const periodTitle = (createdAt: string, now: Date): string => {
  const created = new Date(createdAt);
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  if (created >= startOfToday) return FEED_COPY.notificationsTodaySection;
  if (now.getTime() - created.getTime() < WEEK_MS)
    return FEED_COPY.notificationsThisWeekSection;
  return FEED_COPY.notificationsEarlierSection;
};

// 안 읽은 알림을 맨 위에 모으고, 나머지는 받은 시각으로 나눈다. 목록 순서는 유지한다.
export const groupNotifications = (
  items: readonly Notification[],
  now: Date = new Date(),
): readonly NotificationGroup[] => {
  const groups: { title: string; items: Notification[] }[] = [];
  for (const item of items) {
    const title = item.read
      ? periodTitle(item.createdAt, now)
      : FEED_COPY.newNotificationsSection;
    const group = groups.find(
      (candidate): boolean => candidate.title === title,
    );
    if (group) group.items.push(item);
    else groups.push({ title, items: [item] });
  }
  const isNew = (group: NotificationGroup): boolean =>
    group.title === FEED_COPY.newNotificationsSection;
  return [...groups.filter(isNew), ...groups.filter((g) => !isNew(g))];
};
