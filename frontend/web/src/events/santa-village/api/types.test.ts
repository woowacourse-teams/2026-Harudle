import { describe, expect, it } from '@jest/globals';
import { isMailbox } from './types';

const letter = (letterId: string, comic: unknown): Record<string, unknown> => ({
  letterId,
  senderName: '유나',
  title: '첫눈',
  kind: 'snowman',
  look: {},
  isNew: false,
  createdAt: '2026-12-20T10:00:00+09:00',
  comic,
});
const comic = {
  imageUrl: '/comic.jpg',
  imageUrlExpiresAt: '2026-12-25T01:00:00+09:00',
};

describe('편지함 응답 검사', () => {
  it('열린 편지함에 만화 주소를 받지 못한 편지가 섞여도 목록을 받는다', () => {
    expect(
      isMailbox({
        opened: true,
        opensAt: '2026-12-25T00:00:00+09:00',
        letters: [
          letter('5a17a000-0000-4000-8000-000000000101', comic),
          letter('5a17a000-0000-4000-8000-000000000102', null),
        ],
      }),
    ).toBe(true);
  });

  it('열리기 전 편지함에 만화가 들어 있으면 거절한다', () => {
    expect(
      isMailbox({
        opened: false,
        opensAt: '2026-12-25T00:00:00+09:00',
        letters: [letter('5a17a000-0000-4000-8000-000000000101', comic)],
      }),
    ).toBe(false);
  });
});
