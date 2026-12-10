import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { isRecord } from '../../../shared/utils';
import { canShareNatively, shareNatively } from './nativeShare';

const IMAGE_URL = 'https://cdn.harudle.example/santa-village/photos/1.jpg';
const postMessage = jest.fn<(data: string) => void>();

const setApp = (features?: unknown): void => {
  Object.defineProperties(window, {
    isHarudleApp: { configurable: true, value: true },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
    harudleBridgeFeatures: { configurable: true, value: features },
  });
};

const lastRequest = (): Record<string, unknown> => {
  const request: unknown = JSON.parse(postMessage.mock.calls[0][0]);
  if (!isRecord(request)) throw new Error('Invalid request');
  return request;
};

const reply = (payload: unknown, id: unknown = lastRequest().id): void => {
  window.dispatchEvent(
    new CustomEvent('harudle:message', {
      detail: { id, type: 'share.result', payload },
    }),
  );
};

afterEach((): void => {
  postMessage.mockReset();
  Reflect.deleteProperty(window, 'isHarudleApp');
  Reflect.deleteProperty(window, 'ReactNativeWebView');
  Reflect.deleteProperty(window, 'harudleBridgeFeatures');
});

describe('앱 공유 창을 열 수 있는지', () => {
  it('웹에서는 열 수 없다', () => {
    Object.defineProperty(window, 'harudleBridgeFeatures', {
      configurable: true,
      value: ['share.open'],
    });
    expect(canShareNatively()).toBe(false);
  });

  it('share.open을 알리지 않은 예전 앱에서는 열 수 없다', () => {
    setApp(undefined);
    expect(canShareNatively()).toBe(false);
    setApp(['image.save']);
    expect(canShareNatively()).toBe(false);
  });

  it('share.open을 알린 앱에서는 열 수 있다', () => {
    setApp(['image.save', 'share.open']);
    expect(canShareNatively()).toBe(true);
  });
});

describe('앱 공유 창 열기', () => {
  beforeEach((): void => setApp(['share.open']));

  it('앱에 share.open으로 공유할 내용을 넘기고, 공유하면 shared로 끝난다', async () => {
    const result = shareNatively({ imageUrl: IMAGE_URL });

    expect(lastRequest()).toEqual({
      id: expect.any(String),
      type: 'share.open',
      payload: { imageUrl: IMAGE_URL },
    });
    reply({ status: 'shared' });
    await expect(result).resolves.toBe('shared');
  });

  it('공유 창을 그냥 닫으면 dismissed로 끝난다', async () => {
    const result = shareNatively({ text: '소개', url: 'https://harudle.com' });
    reply({ status: 'dismissed' });
    await expect(result).resolves.toBe('dismissed');
  });

  it('앱이 공유하지 못하면 앱이 알려 준 문구로 실패한다', async () => {
    const result = shareNatively({ url: 'https://harudle.com' });
    reply({ status: 'error', message: '공유할 앱이 없어요.' });
    await expect(result).rejects.toThrow('공유할 앱이 없어요.');
  });

  it('다른 요청의 응답은 무시하고 자기 응답을 기다린다', async () => {
    const result = shareNatively({ url: 'https://harudle.com' });
    reply({ status: 'error', message: '다른 요청' }, 'other-id');
    reply({ status: 'shared' });
    await expect(result).resolves.toBe('shared');
  });

  it('앱이 5분 동안 답하지 않으면 실패하고 더는 응답을 듣지 않는다', async () => {
    jest.useFakeTimers();
    const removeListener = jest.spyOn(window, 'removeEventListener');
    try {
      const result = shareNatively({ url: 'https://harudle.com' });
      let settled = false;
      result.then(
        (): void => {
          settled = true;
        },
        (): void => {
          settled = true;
        },
      );
      jest.advanceTimersByTime(5 * 60_000 - 1);
      await Promise.resolve();
      expect(settled).toBe(false);
      jest.advanceTimersByTime(1);

      await expect(result).rejects.toThrow(
        '공유하지 못했어요. 다시 시도해 주세요.',
      );
      expect(removeListener).toHaveBeenCalledWith(
        'harudle:message',
        expect.any(Function),
      );
    } finally {
      removeListener.mockRestore();
      jest.useRealTimers();
    }
  });

  it('앱 다리가 없으면 바로 실패한다', async () => {
    Reflect.deleteProperty(window, 'ReactNativeWebView');
    await expect(shareNatively({ url: 'https://harudle.com' })).rejects.toThrow(
      '공유하지 못했어요. 다시 시도해 주세요.',
    );
  });
});
