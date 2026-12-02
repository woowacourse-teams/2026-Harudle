import { describe, expect, it } from '@jest/globals';
import { MOCK_SEED_CHARACTERS } from '../../mocks/characterMockData';
import {
  findMentionedCharacters,
  isCharacter,
  type Character,
} from './character';

const [jiwoo, minji] = MOCK_SEED_CHARACTERS as readonly [Character, Character];

describe('캐릭터 응답 검증', (): void => {
  it('외형 설명이 있거나 없는 캐릭터 응답을 받아들인다', (): void => {
    expect(isCharacter(jiwoo)).toBe(true);
    expect(
      isCharacter({
        ...jiwoo,
        appearance: null,
        appearanceStatus: 'NONE',
      }),
    ).toBe(true);
  });

  it.each([
    ['정해지지 않은 관계', { ...jiwoo, role: 'BOSS' }],
    ['정해지지 않은 반영 상태', { ...jiwoo, appearanceStatus: 'DONE' }],
    ['문자열이 아닌 별칭', { ...jiwoo, aliases: [1] }],
    ['문자열이 아닌 외형', { ...jiwoo, appearance: { hairStyle: 'BOB' } }],
    ['안내 문구가 빠진 응답', { ...jiwoo, appearanceNote: undefined }],
  ])('%s는 거부한다', (_, value): void => {
    expect(isCharacter(value)).toBe(false);
  });
});

describe('일기에 나온 캐릭터 찾기', (): void => {
  it('이름이나 별칭이 처음 나온 순서로 고른다', (): void => {
    const doyun: Character = {
      ...minji,
      id: 'doyun',
      name: '도윤',
      aliases: [],
    };

    const found = findMentionedCharacters(
      [minji, doyun],
      '도윤이랑 놀다가 민지랑 마주쳤다.',
    );

    expect(found.map((character): string => character.name)).toEqual([
      '도윤',
      '민지',
    ]);
  });

  it('이름과 별칭이 없으면 고르지 않는다', (): void => {
    expect(findMentionedCharacters([minji], '혼자 산책했다.')).toEqual([]);
  });
});
