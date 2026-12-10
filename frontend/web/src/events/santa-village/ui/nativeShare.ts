import { isNativeApp } from '../../../shared/bridge';
import { isRecord } from '../../../shared/utils';
import { SANTA_VILLAGE_COPY } from '../copy';

const FEATURE = 'share.open';
// 사람이 공유 창을 열어 둔 채 오래 고를 수 있어서 넉넉히 기다린다.
const TIMEOUT_MS = 5 * 60_000;

export interface NativeShareContent {
  readonly text?: string;
  readonly url?: string;
  readonly imageUrl?: string;
}

export type NativeShareResult = 'shared' | 'dismissed';

// 공유 창을 열 수 있는 앱만 harudleBridgeFeatures에 share.open을 넣어 둔다. 예전 앱에는 이 값이 없다.
export const canShareNatively = (): boolean => {
  const features: unknown = Reflect.get(window, 'harudleBridgeFeatures');
  return isNativeApp() && Array.isArray(features) && features.includes(FEATURE);
};

export const shareNatively = (
  content: NativeShareContent,
): Promise<NativeShareResult> => {
  const failed = new Error(SANTA_VILLAGE_COPY.share.shareFailed);
  const bridge = window.ReactNativeWebView;
  if (!bridge) return Promise.reject(failed);

  const id = crypto.randomUUID();
  return new Promise<NativeShareResult>((resolve, reject): void => {
    const finish = (result: NativeShareResult | Error): void => {
      window.clearTimeout(timeout);
      window.removeEventListener('harudle:message', onResult);
      if (result instanceof Error) reject(result);
      else resolve(result);
    };

    const onResult = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const message: unknown = event.detail;
      if (
        !isRecord(message) ||
        message.id !== id ||
        message.type !== 'share.result'
      )
        return;
      const payload = message.payload;
      if (!isRecord(payload)) return;
      if (payload.status === 'shared' || payload.status === 'dismissed')
        finish(payload.status);
      else if (payload.status === 'error')
        finish(
          typeof payload.message === 'string'
            ? new Error(payload.message)
            : failed,
        );
    };

    const timeout = window.setTimeout((): void => finish(failed), TIMEOUT_MS);
    window.addEventListener('harudle:message', onResult);
    try {
      bridge.postMessage(
        JSON.stringify({ id, type: FEATURE, payload: content }),
      );
    } catch {
      finish(failed);
    }
  });
};
