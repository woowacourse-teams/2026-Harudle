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
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { handleWebViewMessage } from './bridge/handleWebViewMessage';
import {
  createFollowNotificationHandoff,
  type FollowNotificationOpen,
} from './push/followNotification';
import {
  refreshPushRegistration,
  stopPushListener,
} from './push/pushRegistration';

const WEB_URL = 'https://www.harudle.com/';
const WEB_ORIGIN = new URL(WEB_URL).origin;

export default function WebViewScreen() {
  // WebView 14.0.1의 기본 제네릭(undefined)이 props를 never로 만드는 타입 오류를 피한다.
  const webViewRef = useRef<WebView<object>>(null);
  const canGoBackRef = useRef(false);
  const [webViewKey, setWebViewKey] = useState(0);

  const handleLoad = (): void => {
    SplashScreen.hide();
  };

  const resetWebView = (): void => {
    canGoBackRef.current = false;
    setWebViewKey((key) => key + 1);
  };

  const sendMessage = useCallback(
    (message: {
      readonly type: string;
      readonly payload: unknown;
      readonly id?: string;
    }): void => {
      webViewRef.current?.injectJavaScript(`
      if (window.location.origin === ${JSON.stringify(WEB_ORIGIN)}) {
        window.dispatchEvent(
          new CustomEvent('harudle:message', {
            detail: ${JSON.stringify(message)}
          })
        );
      }
      true;
    `);
    },
    [],
  );

  const [followNotification] = useState(createFollowNotificationHandoff);
  const sendFollowNotification = useCallback(
    (payload: FollowNotificationOpen): void =>
      sendMessage({ type: 'push.followOpened', payload }),
    [sendMessage],
  );

  useEffect((): (() => void) => {
    let active = true;
    let openedFromBackground = false;
    let unsubscribe: (() => void) | undefined;
    try {
      // Android는 FCM이 표시한 알림과 Expo가 전경에서 표시한 알림을 모두 받는다.
      if (Platform.OS === 'android') {
        const openResponse = (response: NotificationResponse): void => {
          const { content, trigger } = response.notification.request;
          if (
            active &&
            response.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
            trigger &&
            'type' in trigger &&
            trigger.type === 'push'
          ) {
            followNotification.open(content.data, sendFollowNotification);
          }
        };
        const subscription =
          addNotificationResponseReceivedListener(openResponse);
        unsubscribe = (): void => subscription.remove();
        const initialResponse = getLastNotificationResponse();
        if (initialResponse) openResponse(initialResponse);
      } else {
        const messaging = getMessaging();
        unsubscribe = onNotificationOpenedApp(messaging, (message): void => {
          if (
            active &&
            followNotification.open(message.data, sendFollowNotification)
          ) {
            openedFromBackground = true;
          }
        });
        void getInitialNotification(messaging)
          .then((message): void => {
            if (active && !openedFromBackground) {
              followNotification.open(message?.data, sendFollowNotification);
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
  }, [followNotification, sendFollowNotification]);

  useEffect((): (() => void) => {
    const subscription = AppState.addEventListener('change', (state): void => {
      if (state === 'active') {
        refreshPushRegistration((result): void =>
          sendMessage({ type: 'push.registrationResult', payload: result }),
        );
      }
    });
    return (): void => {
      subscription.remove();
      stopPushListener();
    };
  }, [sendMessage]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (canGoBackRef.current && webViewRef.current) {
          webViewRef.current.goBack();
          return true; // 이벤트 처리 완료
        }

        return false; // 기본 뒤로가기 동작
      },
    );

    return () => subscription.remove();
  }, []);

  const APP_CONTEXT_SCRIPT = `
  window.isHarudleApp = true;
  true;
`;

  return (
    <WebView<object>
      key={webViewKey}
      ref={webViewRef}
      style={{ flex: 1 }}
      source={{ uri: WEB_URL }}
      onMessage={(event: WebViewMessageEvent): void => {
        void handleWebViewMessage(
          event,
          (result): void =>
            sendMessage({ type: 'auth.apple.signInResult', payload: result }),
          sendMessage,
          (result): void =>
            sendMessage({ type: 'push.registrationResult', payload: result }),
          WEB_ORIGIN,
          (message): void =>
            followNotification.receive(message, sendFollowNotification),
        );
      }}
      onLoad={handleLoad}
      onRenderProcessGone={resetWebView}
      onContentProcessDidTerminate={resetWebView}
      onNavigationStateChange={(state) => {
        canGoBackRef.current = state.canGoBack;
      }}
      injectedJavaScriptBeforeContentLoaded={APP_CONTEXT_SCRIPT}
      injectedJavaScript={APP_CONTEXT_SCRIPT}
      allowsBackForwardNavigationGestures
    />
  );
}
