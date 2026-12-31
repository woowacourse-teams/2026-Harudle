import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { isLetterId, type LetterId, type Mailbox } from '../api/types';
import MailboxDialog from './MailboxDialog';

// 종이 장면은 WebGL을 쓰므로 편지함 글과 만화만 확인한다.
jest.mock('../scene/engine/village', () => ({
  PIECE_CATALOG: { snowman: { name: '눈사람' } },
  pieceThumb: (): HTMLCanvasElement =>
    globalThis.document.createElement('canvas'),
  paperRedUrl: (): string => '',
  mosaicUrl: (): string => '',
}));

const letterIdOf = (value: string): LetterId => {
  if (!isLetterId(value)) throw new Error('편지 ID 형식이 잘못됐어요.');
  return value;
};

const base = {
  senderName: '유나',
  kind: 'snowman',
  look: {},
  isNew: false,
  createdAt: '2026-12-20T10:00:00+09:00',
} as const;

const mailbox: Mailbox = {
  opened: true,
  opensAt: '2026-12-25T00:00:00+09:00',
  letters: [
    {
      ...base,
      letterId: letterIdOf('5a17a000-0000-4000-8000-000000000101'),
      title: '첫눈',
      comic: {
        imageUrl: '/first-snow.jpg',
        imageUrlExpiresAt: '2026-12-25T01:00:00+09:00',
      },
    },
    {
      ...base,
      letterId: letterIdOf('5a17a000-0000-4000-8000-000000000102'),
      title: '코코아',
      comic: null,
    },
  ],
};

beforeAll((): void => {
  HTMLDialogElement.prototype.showModal = function showModal(): void {
    this.setAttribute('open', '');
  };
});

describe('열린 편지함', () => {
  it('만화를 불러오지 못한 편지는 안내를 보여 주고 나머지 만화는 그대로 보여 준다', () => {
    render(
      <MailboxDialog
        open
        owner="나"
        mailbox={mailbox}
        dDay={0}
        onClose={(): void => {}}
        onFocus={(): void => {}}
      />,
    );

    expect(screen.getByRole('img', { name: '첫눈 네컷만화' })).toHaveAttribute(
      'src',
      '/first-snow.jpg',
    );
    expect(
      screen.getByText(
        '네컷만화를 불러오지 못했어요. 편지함을 다시 열어 주세요.',
      ),
    ).toBeInTheDocument();
  });
});
