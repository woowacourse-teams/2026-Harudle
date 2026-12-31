import type { WebViewMessageEvent } from 'react-native-webview';
import { handleImageAction, type ImageActionResult } from './imageActions';
import { handleShareAction, type ShareResult } from './shareActions';
import {
  handlePushMessage,
  type PushRegistrationResult,
} from '../push/pushRegistration';
import {
  handleAppleSignInMessage,
  type AppleSignInResult,
} from '../auth/appleSignIn';

interface BridgeMessage {
  readonly type: string;
}

const isBridgeMessage = (value: unknown): value is BridgeMessage => {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof value.type === 'string'
  );
};

const isTrustedOrigin = (url: string, webOrigin: string): boolean => {
  try {
    return new URL(url).origin === webOrigin;
  } catch {
    return false;
  }
};

export const handleWebViewMessage = async (
  event: WebViewMessageEvent,
  onAppleSignInResult: (result: AppleSignInResult) => void,
  onImageResult: (result: ImageActionResult) => void,
  onPushResult: (result: PushRegistrationResult) => void,
  onShareResult: (result: ShareResult) => void,
  webOrigin: string,
  onFeedNotificationMessage: (message: BridgeMessage) => void,
): Promise<void> => {
  let message: unknown;
  try {
    message = JSON.parse(event.nativeEvent.data);
  } catch (error) {
    console.log(error);
    return;
  }

  if (!isBridgeMessage(message)) return;

  switch (message.type) {
    case 'push.feedReady':
    case 'push.feedHandled': {
      if (!isTrustedOrigin(event.nativeEvent.url, webOrigin)) return;
      onFeedNotificationMessage(message);
      return;
    }
    case 'push.register':
    case 'push.sync':
    case 'push.unregister': {
      if (!isTrustedOrigin(event.nativeEvent.url, webOrigin)) return;
      await handlePushMessage(message, onPushResult);
      return;
    }
    case 'image.save':
    case 'image.copy': {
      // 외부 페이지에서는 앱의 이미지 기능을 실행하지 않는다.
      if (!isTrustedOrigin(event.nativeEvent.url, webOrigin)) return;
      const result = await handleImageAction(message);
      if (result) onImageResult(result);
      return;
    }
    case 'share.open': {
      try {
        if (new URL(event.nativeEvent.url).origin !== webOrigin)
          return;
      } catch {
        return;
      }
      const result = await handleShareAction(message);
      if (result) onShareResult(result);
      return;
    }
    case 'auth.apple.signIn': {
      const result = await handleAppleSignInMessage(message);
      if (result) onAppleSignInResult(result);
      return;
    }
    default:
      return;
  }
};
