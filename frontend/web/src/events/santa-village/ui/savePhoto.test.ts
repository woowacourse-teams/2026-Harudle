import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { isRecord } from '../../../shared/utils';
import type { UploadedPhoto } from '../api/types';
import { savePhoto } from './savePhoto';

const mockUploadPhoto = jest.fn<(photo: Blob) => Promise<UploadedPhoto>>();
jest.mock('../api/villageApi', () => ({
  uploadPhoto: (photo: Blob) => mockUploadPhoto(photo),
}));

const IMAGE_URL = 'https://cdn.harudle.example/santa-village/photos/1.jpg';
const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
const postMessage = jest.fn<(data: string) => void>();

const reply = (payload: unknown): void => {
  postMessage.mockImplementation((data): void => {
    const request: unknown = JSON.parse(data);
    if (!isRecord(request)) throw new Error('Invalid request');
    window.dispatchEvent(
      new CustomEvent('harudle:message', {
        detail: { id: request.id, type: 'image.result', payload },
      }),
    );
  });
};

const sentToApp = (): unknown[] =>
  postMessage.mock.calls.map(([data]): unknown => JSON.parse(data));

afterEach((): void => {
  mockUploadPhoto.mockReset();
  postMessage.mockReset();
  Reflect.deleteProperty(window, 'isHarudleApp');
  Reflect.deleteProperty(window, 'ReactNativeWebView');
});

describe('웹에서 사진 저장', () => {
  it('올리지 않고 사진 파일을 내려받는다', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (): string => 'blob:photo',
    });
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement): void {
        expect(this.href).toBe('blob:photo');
        expect(this.download).toBe('village.jpg');
      });

    await savePhoto(photo, 'village.jpg');

    expect(click).toHaveBeenCalledTimes(1);
    expect(mockUploadPhoto).not.toHaveBeenCalled();
    click.mockRestore();
  });
});

describe('앱에서 사진 저장', () => {
  beforeEach((): void => {
    Object.defineProperties(window, {
      isHarudleApp: { configurable: true, value: true },
      ReactNativeWebView: { configurable: true, value: { postMessage } },
    });
  });

  it('사진을 올려 받은 https 주소를 앱에 넘기고, 앱이 저장을 마치면 끝난다', async () => {
    mockUploadPhoto.mockResolvedValue({
      imageUrl: IMAGE_URL,
      expiresAt: '2026-12-10T10:00:00Z',
    });
    reply({ status: 'success' });

    await expect(savePhoto(photo, 'village.jpg')).resolves.toBeUndefined();

    expect(mockUploadPhoto).toHaveBeenCalledWith(photo);
    expect(sentToApp()).toEqual([
      expect.objectContaining({
        type: 'image.save',
        payload: { imageUrl: IMAGE_URL },
      }),
    ]);
  });

  it('사진을 올리지 못하면 앱에 저장을 부탁하지 않고 실패 문구로 끝난다', async () => {
    mockUploadPhoto.mockRejectedValue(new Error('503'));

    await expect(savePhoto(photo, 'village.jpg')).rejects.toThrow(
      '사진을 저장하지 못했어요. 다시 시도해 주세요.',
    );
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('앱이 저장하지 못하면 앱이 알려 준 문구로 끝난다', async () => {
    mockUploadPhoto.mockResolvedValue({
      imageUrl: IMAGE_URL,
      expiresAt: '2026-12-10T10:00:00Z',
    });
    reply({
      status: 'error',
      message: '사진 저장 권한이 필요해요. 휴대폰 설정에서 허용해 주세요.',
    });

    await expect(savePhoto(photo, 'village.jpg')).rejects.toThrow(
      '사진 저장 권한이 필요해요. 휴대폰 설정에서 허용해 주세요.',
    );
  });
});
