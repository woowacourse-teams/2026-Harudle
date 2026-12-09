import friendsBirthday from './comics/friends-birthday.jpg';
import schoolPresentation from './comics/school-presentation.jpg';
import slackFavorite from './comics/slack-favorite.jpg';
import slackSongQuiz from './comics/slack-song-quiz.jpg';
import slackToothpaste from './comics/slack-toothpaste.jpg';
import workDifferentPages from './comics/work-different-pages.jpg';
import {
  isLetterId,
  isVillageId,
  type LetterId,
  type Look,
  type MainPiece,
  type PieceKind,
  type PieceSize,
  type Placement,
  type Village,
  type VillageId,
} from '../api/types';

export const COMIC_IMAGES = [
  friendsBirthday,
  workDifferentPages,
  schoolPresentation,
  slackToothpaste,
  slackSongQuiz,
  slackFavorite,
] as const;

export interface MockLetter {
  readonly letterId: LetterId;
  readonly senderName: string;
  readonly title: string;
  readonly kind: PieceKind;
  readonly look: Look;
  readonly size: PieceSize;
  placement: Placement;
  readonly generationId: string;
  readonly createdAt: string;
  seen: boolean;
}

export interface MockVillage {
  readonly villageId: VillageId;
  readonly ownerNickname: string | null;
  main: MainPiece;
  readonly letters: MockLetter[];
}

const mockUuid = (n: number): string =>
  `5a17a000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const villageIdOf = (n: number): VillageId => {
  const value = mockUuid(n);
  if (!isVillageId(value)) throw new Error('목 마을 ID 형식이 잘못됐어요.');
  return value;
};

export const letterIdOf = (n: number): LetterId => {
  const value = mockUuid(n);
  if (!isLetterId(value)) throw new Error('목 편지 ID 형식이 잘못됐어요.');
  return value;
};

export const MY_VILLAGE_ID = villageIdOf(1);
export const FRIEND_VILLAGE_ID = villageIdOf(2);

const SAMPLE_LETTERS: readonly (readonly [
  string,
  string,
  PieceKind,
  number,
  number,
])[] = [
  ['도윤', '같이 트리 보러 가자', 'tree', -6.97, -9],
  ['서아', '첫눈 오던 날', 'snowman', -6.92, -1.5],
  ['지우', '바쁜 한 해 고생했어', 'reindeer', 11.42, -2.5],
  ['하준', '생일 선물 고마웠어', 'gifts', -4.77, -7],
];

const sampleLetters = (offset: number): MockLetter[] =>
  SAMPLE_LETTERS.map(([senderName, title, kind, x, z], index): MockLetter => ({
    letterId: letterIdOf(offset + index),
    senderName,
    title,
    kind,
    look: {},
    size: 'MEDIUM',
    placement: { x, z, yaw: 0.1 },
    generationId: mockUuid(offset + index + 50),
    createdAt: new Date(Date.UTC(2026, 11, 5 + index)).toISOString(),
    seen: index < 2,
  }));

const seed = (): { mine: MockVillage | null; friend: MockVillage } => ({
  mine: {
    villageId: MY_VILLAGE_ID,
    ownerNickname: '하루들',
    main: { kind: 'teddy', look: { main: '#a8703f' }, yaw: 0.22 },
    letters: sampleLetters(100),
  },
  friend: {
    villageId: FRIEND_VILLAGE_ID,
    ownerNickname: '연준',
    main: { kind: 'tree', look: {}, yaw: 0 },
    letters: sampleLetters(200),
  },
});

export const mockVillages = seed();

export const OPENS_AT = '2026-12-25T00:00:00+09:00';
export const CLOSES_AT = '2026-12-26T00:00:00+09:00';

export const toVillage = (village: MockVillage): Village => ({
  villageId: village.villageId,
  ownerNickname: village.ownerNickname,
  main: village.main,
  pieces: village.letters.map(
    ({ letterId, senderName, kind, look, size, placement }) => ({
      letterId,
      senderName,
      kind,
      look,
      size,
      placement,
    }),
  ),
  letterCount: village.letters.length,
  opensAt: OPENS_AT,
  closesAt: CLOSES_AT,
});
