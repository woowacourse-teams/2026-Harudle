import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';
import {
  addNotificationResponseReceivedListener,
  DEFAULT_ACTION_IDENTIFIER,
  getLastNotificationResponse,
  type NotificationResponse,
} from 'expo-notifications';
import { Platform } from 'react-native';

export const subscribeToNotificationOpens = (
  open: (data: unknown) => void,
): (() => void) => {
  let active = true;
  let unsubscribe: (() => void) | undefined;

  try {
    if (Platform.OS === 'android') {
      // FCM이 표시한 알림과 Expo가 전경에서 표시한 푸시 알림을 모두 받는다.
      const openResponse = (response: NotificationResponse): void => {
        const { content, trigger } = response.notification.request;
        if (
          active &&
          response.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
          trigger &&
          'type' in trigger &&
          trigger.type === 'push'
        ) {
          open(content.data);
        }
      };
      const subscription =
        addNotificationResponseReceivedListener(openResponse);
      unsubscribe = (): void => subscription.remove();
      const initialResponse = getLastNotificationResponse();
      if (initialResponse) openResponse(initialResponse);
    } else {
      const messaging = getMessaging();
      let openedFromBackground = false;
      unsubscribe = onNotificationOpenedApp(messaging, (message): void => {
        if (!active) return;
        openedFromBackground = true;
        open(message.data);
      });
      void getInitialNotification(messaging)
        .then((message): void => {
          if (active && !openedFromBackground && message) {
            open(message.data);
          }
        })
        .catch((error: unknown): void => {
          if (__DEV__)
            console.warn('[push] initial notification failed', error);
        });
    }
  } catch (error: unknown) {
    if (__DEV__) console.warn('[push] notification listener failed', error);
  }

  return (): void => {
    active = false;
    unsubscribe?.();
  };
};
