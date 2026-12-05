export interface FollowNotificationOpen {
  readonly eventId: string;
  readonly actorUserId: string;
  readonly recipientUserId: string;
}

type SendNotification = (notification: FollowNotificationOpen) => void;

interface FollowNotificationHandoff {
  readonly open: (data: unknown, send: SendNotification) => boolean;
  readonly webLoading: () => void;
  readonly receive: (message: unknown, send: SendNotification) => void;
}

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const readFollowNotification = (
  data: unknown,
): FollowNotificationOpen | null => {
  if (
    typeof data !== 'object' ||
    data === null ||
    !('type' in data) ||
    data.type !== 'FOLLOW_CREATED' ||
    !('eventId' in data) ||
    !isUuid(data.eventId) ||
    !('actorUserId' in data) ||
    !isUuid(data.actorUserId) ||
    !('recipientUserId' in data) ||
    !isUuid(data.recipientUserId)
  ) {
    return null;
  }
  const actorUserId = data.actorUserId.toLowerCase();
  const recipientUserId = data.recipientUserId.toLowerCase();
  if (actorUserId === recipientUserId) return null;
  return { eventId: data.eventId.toLowerCase(), actorUserId, recipientUserId };
};

export const createFollowNotificationHandoff =
  (): FollowNotificationHandoff => {
    let webReady = false;
    let pending: FollowNotificationOpen | null = null;
    const openedEvents = new Set<string>();

    const sendPending = (send: SendNotification): void => {
      if (webReady && pending) send(pending);
    };

    return {
      open: (data, send): boolean => {
        const notification = readFollowNotification(data);
        if (!notification || openedEvents.has(notification.eventId))
          return false;
        openedEvents.add(notification.eventId);
        pending = notification;
        sendPending(send);
        return true;
      },
      webLoading: (): void => {
        webReady = false;
      },
      receive: (message, send): void => {
        if (
          typeof message !== 'object' ||
          message === null ||
          !('type' in message)
        )
          return;
        if (message.type === 'push.followReady') {
          webReady = true;
          sendPending(send);
        }
        if (
          message.type === 'push.followHandled' &&
          'eventId' in message &&
          pending?.eventId === message.eventId
        ) {
          pending = null;
        }
      },
    };
  };
