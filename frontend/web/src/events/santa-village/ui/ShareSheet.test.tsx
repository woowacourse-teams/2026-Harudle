import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { isRecord } from '../../../shared/utils';
import type { UploadedPhoto } from '../api/types';
import ShareSheet from './ShareSheet';

jest.mock('../scene/engine/village', () => ({
  paperRedUrl: (): string => '',
}));

const mockUploadPhoto = jest.fn<(photo: Blob) => Promise<UploadedPhoto>>();
jest.mock('../api/villageApi', () => ({
  uploadPhoto: (photo: Blob) => mockUploadPhoto(photo),
}));

const shot = {
  blob: new Blob(['jpeg'], { type: 'image/jpeg' }),
  url: 'blob:shot',
};
const link = {
  title: '연준의 산타마을',
  text: '산타마을에 네컷만화 편지가 4통 쌓였어요\n5번째 편지 쓰러 가기',
  url: 'https://harudle.com/village/5a17a000-0000-4000-8000-000000000001',
};

const IMAGE_URL = 'https://cdn.harudle.example/santa-village/photos/1.jpg';

const share = jest.fn<(data: ShareData) => Promise<void>>();
const writeText = jest.fn<(text: string) => Promise<void>>();
const postMessage = jest.fn<(data: string) => void>();

const setShare = (canShare: ((data: ShareData) => boolean) | undefined) => {
  Object.defineProperty(navigator, 'canShare', {
    configurable: true,
    value: canShare,
  });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: canShare ? share : undefined,
  });
};

const open = () => {
  const onDone = jest.fn<(message: string) => void>();
  render(
    <ShareSheet
      shot={shot}
      link={link}
      onClose={(): void => {}}
      onDone={onDone}
    />,
  );
  return onDone;
};

beforeAll((): void => {
  HTMLDialogElement.prototype.showModal = function showModal(): void {
    this.setAttribute('open', '');
  };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: (): boolean => false,
  });
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (): string => 'blob:saved',
  });
  share.mockResolvedValue();
  writeText.mockResolvedValue();
});

afterEach((): void => {
  share.mockClear();
  writeText.mockReset();
  writeText.mockResolvedValue();
  mockUploadPhoto.mockReset();
  postMessage.mockReset();
  Reflect.deleteProperty(window, 'isHarudleApp');
  Reflect.deleteProperty(window, 'ReactNativeWebView');
  Reflect.deleteProperty(window, 'harudleBridgeFeatures');
});

// 공유 창을 여는 앱이다. 받은 요청마다 status로 답한다.
const setShareApp = (status: string): void => {
  Object.defineProperties(window, {
    isHarudleApp: { configurable: true, value: true },
    harudleBridgeFeatures: { configurable: true, value: ['share.open'] },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });
  postMessage.mockImplementation((data): void => {
    const request: unknown = JSON.parse(data);
    if (!isRecord(request)) throw new Error('Invalid request');
    window.dispatchEvent(
      new CustomEvent('harudle:message', {
        detail: {
          id: request.id,
          type: 'share.result',
          payload:
            status === 'error'
              ? { status, message: '공유할 앱이 없어요.' }
              : { status },
        },
      }),
    );
  });
};

const sentToApp = (): unknown[] =>
  postMessage.mock.calls.map(([data]): unknown => JSON.parse(data));

describe('내 마을 공유', () => {
  it('사진으로 공유하면 공유 창에 사진 파일만 넘긴다', async () => {
    setShare((): boolean => true);
    open();
    await userEvent.click(
      screen.getByRole('button', { name: '사진으로 공유' }),
    );

    expect(share).toHaveBeenCalledTimes(1);
    const data = share.mock.calls[0][0];
    expect(Object.keys(data)).toEqual(['files']);
    expect(data.files?.[0]).toMatchObject({
      name: 'santa-village.jpg',
      type: 'image/jpeg',
    });
  });

  it('사진을 넘길 수 없으면 사진을 저장한다', async () => {
    setShare(undefined);
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation((): void => {});
    const onDone = open();
    await userEvent.click(
      screen.getByRole('button', { name: '사진으로 공유' }),
    );

    expect(click).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(
      '사진을 저장했어요. 올리고 싶은 SNS에서 골라 주세요.',
    );
    click.mockRestore();
  });

  it('공유 창이 있으면 링크 공유 단추 하나로 제목, 두 줄 소개, 마을 주소를 넘긴다', async () => {
    setShare((): boolean => true);
    open();
    expect(screen.queryByRole('button', { name: '링크 복사' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '링크 공유' }));

    expect(share).toHaveBeenCalledWith(link);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('공유 창이 없으면 링크 복사 단추로 마을 주소만 복사한다', async () => {
    setShare(undefined);
    const onDone = open();
    expect(screen.queryByRole('button', { name: '링크 공유' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '링크 복사' }));

    await waitFor((): void => expect(writeText).toHaveBeenCalledWith(link.url));
    expect(onDone).toHaveBeenCalledWith('링크를 복사했어요.');
  });

  it('복사하지 못하면 복사했다고 알리지 않는다', async () => {
    setShare(undefined);
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    const onDone = open();
    await userEvent.click(screen.getByRole('button', { name: '링크 복사' }));

    await waitFor((): void =>
      expect(onDone).toHaveBeenCalledWith(
        '링크를 복사하지 못했어요. 다시 시도해 주세요.',
      ),
    );
    expect(onDone).not.toHaveBeenCalledWith('링크를 복사했어요.');
  });
});

describe('공유 창을 여는 앱에서 내 마을 공유', () => {
  it('사진으로 공유하면 사진을 올린 https 주소로 앱 공유 창을 연다', async () => {
    setShare((): boolean => true);
    setShareApp('shared');
    mockUploadPhoto.mockResolvedValue({
      imageUrl: IMAGE_URL,
      expiresAt: '2026-12-10T10:00:00Z',
    });
    const onDone = open();
    await userEvent.click(
      screen.getByRole('button', { name: '사진으로 공유' }),
    );

    await waitFor((): void =>
      expect(sentToApp()).toEqual([
        expect.objectContaining({
          type: 'share.open',
          payload: { imageUrl: IMAGE_URL },
        }),
      ]),
    );
    expect(mockUploadPhoto).toHaveBeenCalledWith(shot.blob);
    expect(share).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('링크 공유는 두 줄 소개와 마을 주소로 앱 공유 창을 연다', async () => {
    setShare(undefined);
    setShareApp('dismissed');
    const onDone = open();
    await userEvent.click(screen.getByRole('button', { name: '링크 공유' }));

    expect(sentToApp()).toEqual([
      expect.objectContaining({
        type: 'share.open',
        payload: { text: link.text, url: link.url },
      }),
    ]);
    expect(writeText).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('앱이 공유하지 못하면 실패를 알린다', async () => {
    setShare(undefined);
    setShareApp('error');
    const onDone = open();
    await userEvent.click(screen.getByRole('button', { name: '링크 공유' }));

    await waitFor((): void =>
      expect(onDone).toHaveBeenCalledWith(
        '공유하지 못했어요. 다시 시도해 주세요.',
      ),
    );
  });

  it('사진을 올리지 못하면 앱 공유 창을 열지 않고 실패를 알린다', async () => {
    setShare(undefined);
    setShareApp('shared');
    mockUploadPhoto.mockRejectedValue(new Error('503'));
    const onDone = open();
    await userEvent.click(
      screen.getByRole('button', { name: '사진으로 공유' }),
    );

    await waitFor((): void =>
      expect(onDone).toHaveBeenCalledWith(
        '공유하지 못했어요. 다시 시도해 주세요.',
      ),
    );
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('공유하는 동안에는 두 단추를 누를 수 없다', async () => {
    setShare(undefined);
    setShareApp('shared');
    let finishUpload = (): void => {};
    mockUploadPhoto.mockReturnValue(
      new Promise<UploadedPhoto>((resolve): void => {
        finishUpload = (): void =>
          resolve({ imageUrl: IMAGE_URL, expiresAt: '2026-12-10T10:00:00Z' });
      }),
    );
    open();
    await userEvent.click(
      screen.getByRole('button', { name: '사진으로 공유' }),
    );

    expect(
      screen.getByRole('button', { name: '사진으로 공유' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: '링크 공유' })).toBeDisabled();
    finishUpload();
    await waitFor((): void =>
      expect(screen.getByRole('button', { name: '링크 공유' })).toBeEnabled(),
    );
  });
});
