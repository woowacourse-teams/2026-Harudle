import { useEffect, useEffectEvent, useRef } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { isFromApp } from '../../shared/appNavigation';
import { isRecord } from '../../shared/utils';

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const NativeFeedNotification = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const handledEvents = useRef(new Set<string>());

  const openFeed = useEffectEvent((feedId: string, eventId: string): void => {
    const currentFeedId = matchPath('/feeds/:feedId', location.pathname)?.params
      .feedId;
    const sameFeed = currentFeedId?.toLowerCase() === feedId;
    void navigate(`/feeds/${feedId}`, {
      replace: sameFeed,
      state: {
        fromApp: !sameFeed || isFromApp(location.state),
        feedPushEventId: eventId,
      },
    });
  });

  useEffect((): (() => void) | undefined => {
    const bridge = window.ReactNativeWebView;
    if (!bridge) return;

    const handleNativeMessage = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const message: unknown = event.detail;
      if (!isRecord(message) || message.type !== 'push.feedOpened') return;
      const { payload } = message;
      if (
        !isRecord(payload) ||
        !isUuid(payload.feedId) ||
        !isUuid(payload.eventId)
      )
        return;

      const eventId = payload.eventId.toLowerCase();
      if (!handledEvents.current.has(eventId)) {
        handledEvents.current.add(eventId);
        openFeed(payload.feedId.toLowerCase(), eventId);
      }
      bridge.postMessage(JSON.stringify({ type: 'push.feedHandled', eventId }));
    };

    window.addEventListener('harudle:message', handleNativeMessage);
    bridge.postMessage(JSON.stringify({ type: 'push.feedReady' }));
    return (): void => {
      window.removeEventListener('harudle:message', handleNativeMessage);
    };
  }, []);

  return null;
};

export default NativeFeedNotification;
