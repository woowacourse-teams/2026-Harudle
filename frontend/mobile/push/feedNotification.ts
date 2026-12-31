export interface FeedNotificationOpen {
  readonly eventId: string;
  readonly feedId: string;
}

type SendFeedNotification = (notification: FeedNotificationOpen) => void;

interface FeedNotificationHandoff {
  readonly open: (data: unknown, send: SendFeedNotification) => boolean;
  readonly receive: (message: unknown, send: SendFeedNotification) => void;
}

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const readFeedNotification = (data: unknown): FeedNotificationOpen | null => {
  if (
    typeof data !== 'object' ||
    data === null ||
    !('type' in data) ||
    data.type !== 'FEED_PUBLISHED' ||
    !('eventId' in data) ||
    !isUuid(data.eventId) ||
    !('feedId' in data) ||
    !isUuid(data.feedId)
  ) {
    return null;
  }

  return {
    eventId: data.eventId.toLowerCase(),
    feedId: data.feedId.toLowerCase(),
  };
};

export const createFeedNotificationHandoff = (): FeedNotificationHandoff => {
  let pending: FeedNotificationOpen | null = null;
  const openedEvents = new Set<string>();

  return {
    open: (data, send): boolean => {
      const notification = readFeedNotification(data);
      if (!notification || openedEvents.has(notification.eventId)) return false;

      openedEvents.add(notification.eventId);
      pending = notification;
      send(notification);
      return true;
    },
    receive: (message, send): void => {
      if (
        typeof message !== 'object' ||
        message === null ||
        !('type' in message)
      )
        return;

      if (message.type === 'push.feedReady' && pending) {
        send(pending);
      }
      if (
        message.type === 'push.feedHandled' &&
        'eventId' in message &&
        pending?.eventId === message.eventId
      ) {
        pending = null;
      }
    },
  };
};
