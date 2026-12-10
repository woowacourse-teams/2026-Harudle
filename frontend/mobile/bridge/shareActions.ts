import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform, Share } from 'react-native';

const MAX_TEXT_LENGTH = 500;
const ERROR_MESSAGE = '공유하지 못했어요. 다시 시도해 주세요.';
const UNAVAILABLE_MESSAGE = '이 휴대폰에서는 공유할 수 없어요.';

interface ShareOpenMessage {
  readonly id: string;
  readonly type: 'share.open';
  readonly payload: unknown;
}

type ShareRequest =
  | { readonly kind: 'link'; readonly text?: string; readonly url: string }
  | { readonly kind: 'image'; readonly imageUrl: string };

export interface ShareResult {
  readonly id: string;
  readonly type: 'share.result';
  readonly payload:
    | { readonly status: 'shared' }
    | { readonly status: 'dismissed' }
    | { readonly status: 'error'; readonly message: string };
}

const isShareOpenMessage = (value: unknown): value is ShareOpenMessage => {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    'type' in value &&
    value.type === 'share.open' &&
    'payload' in value
  );
};

const parseHttpsUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
};

const parseShareRequest = (payload: unknown): ShareRequest | null => {
  if (typeof payload !== 'object' || payload === null) return null;

  const text = 'text' in payload ? payload.text : undefined;
  const url = 'url' in payload ? payload.url : undefined;
  const imageUrl = 'imageUrl' in payload ? payload.imageUrl : undefined;
  if (
    text !== undefined &&
    (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH)
  ) {
    return null;
  }

  if (imageUrl !== undefined) {
    const parsedImageUrl = parseHttpsUrl(imageUrl);
    return parsedImageUrl ? { kind: 'image', imageUrl: parsedImageUrl } : null;
  }

  const parsedUrl = parseHttpsUrl(url);
  return parsedUrl ? { kind: 'link', text, url: parsedUrl } : null;
};

const shareLink = async (
  request: Extract<ShareRequest, { kind: 'link' }>,
): Promise<'shared' | 'dismissed'> => {
  // 글과 주소를 따로 넘기면 iOS 카카오톡이 말풍선 두 개로 보내므로, 글이 있으면 한 덩어리로 넘긴다.
  // 글이 없을 때 iOS는 url로 넘겨야 공유 창 위에 링크 미리보기가 보이고, Android는 message만 보낸다.
  const content = request.text
    ? { message: `${request.text}\n${request.url}` }
    : Platform.OS === 'ios'
      ? { url: request.url }
      : { message: request.url };
  const result = await Share.share(content);
  return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
};

const shareImage = async (imageUrl: string): Promise<void> => {
  const directory = new Directory(Paths.cache, 'harudle-share');
  // Android는 받는 앱이 파일을 읽기 전에 공유가 끝날 수 있어, 이전 공유 파일을 다음 공유 때 지운다.
  try {
    if (directory.exists) directory.delete();
  } catch {
    /* 캐시 파일은 OS 정리에 맡긴다. */
  }
  directory.create({ intermediates: true, idempotent: true });

  const image = new File(directory, `harudle-${Date.now()}.jpeg`);
  await File.downloadFileAsync(imageUrl, image);
  await shareAsync(image.uri, {
    mimeType: 'image/jpeg',
    UTI: 'public.jpeg',
    dialogTitle: '공유하기',
  });
};

export const handleShareAction = async (
  message: unknown,
): Promise<ShareResult | null> => {
  if (!isShareOpenMessage(message)) return null;

  const toResult = (payload: ShareResult['payload']): ShareResult => ({
    id: message.id,
    type: 'share.result',
    payload,
  });

  const request = parseShareRequest(message.payload);
  if (!request) {
    if (__DEV__) {
      console.warn('[shareActions] invalid payload', { requestId: message.id });
    }
    return toResult({ status: 'error', message: ERROR_MESSAGE });
  }

  try {
    if (request.kind === 'link') {
      return toResult({ status: await shareLink(request) });
    }

    if (!(await isAvailableAsync())) {
      return toResult({ status: 'error', message: UNAVAILABLE_MESSAGE });
    }
    // expo-sharing은 공유와 닫기를 구분하지 못해 창이 닫히면 shared로 보낸다.
    await shareImage(request.imageUrl);
    return toResult({ status: 'shared' });
  } catch (error: unknown) {
    if (__DEV__) {
      console.warn('[shareActions] failed', {
        requestId: message.id,
        kind: request.kind,
        error:
          error instanceof Error
            ? error.message.replace(/https?:\/\/\S+/g, '[URL]')
            : 'Unknown error',
      });
    }
    return toResult({ status: 'error', message: ERROR_MESSAGE });
  }
};
