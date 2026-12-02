import type { Character } from '../domain/character/character';

export const MOCK_MAX_CHARACTER_COUNT = 8;

export const MOCK_SEED_CHARACTERS: readonly Character[] = [
  {
    id: '0f9f3a6e-8a7b-4c1d-9e2f-3b4a5c6d7e81',
    role: 'PROTAGONIST',
    name: '지우',
    aliases: ['나'],
    appearance:
      '짙은 갈색 앞머리 있는 단발에 동그란 안경, 주로 겨자색 후드티와 연청바지를 입어요',
    appearanceStatus: 'APPLIED',
    appearanceNote: null,
    version: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c52',
    role: 'FRIEND',
    name: '민지',
    aliases: ['민지야', '민지랑'],
    appearance:
      '검은 긴 생머리 포니테일, 베레모, 남색 줄무늬 티에 검정 치마, 주근깨, 별 모양 귀걸이',
    appearanceStatus: 'APPLIED',
    appearanceNote: '주근깨는 그림에 반영되지 않아요.',
    version: 1,
    createdAt: '2026-12-01T00:01:00Z',
    updatedAt: '2026-12-01T00:01:00Z',
  },
];
