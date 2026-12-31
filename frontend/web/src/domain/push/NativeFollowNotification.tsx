import { useEffect, useEffectEvent, useRef } from 'react';
import { useNavigate } from 'react-router';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from '../../shared/constants';
import { isRecord } from '../../shared/utils';
import { getProfileViewer } from '../user/profile';

interface FollowNotification {
  readonly eventId: string;
  readonly actorUserId: string;
  readonly recipientUserId: string;
}

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const isFollowNotification = (value: unknown): value is FollowNotification =>
  isRecord(value) &&
  isUuid(value.eventId) &&
  isUuid(value.actorUserId) &&
  isUuid(value.recipientUserId) &&
  value.actorUserId !== value.recipientUserId;

const hasLogin = (): boolean => {
  try {
    return localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
};

const NativeFollowNotification = () => {
  const navigate = useNavigate();
  const handledEvents = useRef(new Set<string>());
  const navigateToProfile = useEffectEvent((actorUserId: string): void => {
    void navigate(`/users/${actorUserId}`, { state: { fromApp: true } });
  });

  useEffect((): (() => void) | undefined => {
    const bridge = window.ReactNativeWebView;
    if (!bridge) return;

    let current: { eventId: string; controller: AbortController } | undefined;
    const acknowledge = (eventId: string): void => {
      bridge.postMessage(
        JSON.stringify({ type: 'push.followHandled', eventId }),
      );
    };

    const openProfile = async (
      notification: FollowNotification,
      signal: AbortSignal,
    ): Promise<void> => {
      const { eventId, actorUserId, recipientUserId } = notification;
      let viewerId: string | undefined;
      try {
        if (hasLogin()) {
          viewerId = (await getProfileViewer(signal)).id;
        }
      } catch {
        // 계정을 확인할 수 없으면 현재 화면을 유지한다.
      }
      if (signal.aborted) return;
      handledEvents.current.add(eventId);
      current = undefined;
      acknowledge(eventId);
      if (viewerId === recipientUserId && hasLogin()) {
        navigateToProfile(actorUserId);
      }
    };

    const handleNativeMessage = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const message: unknown = event.detail;
      if (
        !isRecord(message) ||
        message.type !== 'push.followOpened' ||
        !isFollowNotification(message.payload)
      )
        return;
      const notification = message.payload;
      if (handledEvents.current.has(notification.eventId)) {
        acknowledge(notification.eventId);
        return;
      }
      if (current?.eventId === notification.eventId) return;
      current?.controller.abort();
      const controller = new AbortController();
      current = { eventId: notification.eventId, controller };
      void openProfile(notification, controller.signal);
    };

    window.addEventListener('harudle:message', handleNativeMessage);
    bridge.postMessage(JSON.stringify({ type: 'push.followReady' }));
    return (): void => {
      current?.controller.abort();
      window.removeEventListener('harudle:message', handleNativeMessage);
    };
  }, []);

  return null;
};

export default NativeFollowNotification;
