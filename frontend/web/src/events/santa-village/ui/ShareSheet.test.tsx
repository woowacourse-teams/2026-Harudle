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
import ShareSheet from './ShareSheet';

jest.mock('../scene/engine/village', () => ({
  paperRedUrl: (): string => '',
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

const share = jest.fn<(data: ShareData) => Promise<void>>();
const writeText = jest.fn<(text: string) => Promise<void>>();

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
});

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

  it('링크로 공유하면 제목, 두 줄 소개, 마을 주소를 공유 창에 넘긴다', async () => {
    setShare((): boolean => true);
    open();
    await userEvent.click(screen.getByRole('button', { name: '링크로 공유' }));

    expect(share).toHaveBeenCalledWith(link);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('공유 창이 없으면 같은 소개와 주소를 복사한다', async () => {
    setShare(undefined);
    const onDone = open();
    await userEvent.click(screen.getByRole('button', { name: '링크로 공유' }));

    await waitFor((): void =>
      expect(writeText).toHaveBeenCalledWith(`${link.text}\n\n${link.url}`),
    );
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

  it('링크 복사는 공유 창 없이 소개와 주소를 복사한다', async () => {
    setShare((): boolean => true);
    open();
    await userEvent.click(screen.getByRole('button', { name: '링크 복사' }));

    expect(writeText).toHaveBeenCalledWith(`${link.text}\n\n${link.url}`);
    expect(share).not.toHaveBeenCalled();
  });
});
