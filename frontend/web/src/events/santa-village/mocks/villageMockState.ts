import friendsBirthday from './comics/friends-birthday.jpg';
import schoolPresentation from './comics/school-presentation.jpg';
import slackFavorite from './comics/slack-favorite.jpg';
import slackSongQuiz from './comics/slack-song-quiz.jpg';
import slackToothpaste from './comics/slack-toothpaste.jpg';
import workDifferentPages from './comics/work-different-pages.jpg';
import {
  isLetterId,
  isLook,
  isMainKind,
  isPieceKind,
  isSceneryPlacement,
  isVillageId,
  PIECE_SIZES,
  type LetterId,
  type Look,
  type MainPiece,
  type PieceKind,
  type PieceSize,
  type Placement,
  type SceneryPlacement,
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
  // 목 회원이 보낸 편지에만 있다. 하루 한 통을 셀 때 쓴다.
  readonly senderId?: string;
}

export interface MockVillage {
  readonly villageId: VillageId;
  readonly ownerNickname: string | null;
  main: MainPiece;
  readonly letters: MockLetter[];
  // 이 필드가 생기기 전에 탭에 저장한 마을에는 없다.
  scenery?: SceneryPlacement[];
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
  ['도윤', '같이 트리 보러 가자', 'tree', -9.2, -11.5],
  ['서아', '첫눈 오던 날', 'snowman', -9.5, -3.5],
  ['지우', '바쁜 한 해 고생했어', 'reindeer', 12.2, -4.2],
  ['하준', '생일 선물 고마웠어', 'gifts', -7.2, -9.8],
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

// 새로고침해도 편집과 편지가 남도록 탭 저장소에 둔다. E2E는 테스트마다 새 브라우저라 서로 섞이지 않는다.
const STORAGE_KEY = 'harudle:mock:santa-village:v1';

type MockState = ReturnType<typeof seed>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isMockLetter = (value: unknown): value is MockLetter =>
  isRecord(value) &&
  isLetterId(value.letterId) &&
  typeof value.senderName === 'string' &&
  typeof value.title === 'string' &&
  isPieceKind(value.kind) &&
  isLook(value.look) &&
  PIECE_SIZES.some((size): boolean => size === value.size) &&
  isRecord(value.placement) &&
  typeof value.placement.x === 'number' &&
  typeof value.placement.z === 'number' &&
  typeof value.placement.yaw === 'number' &&
  typeof value.generationId === 'string' &&
  typeof value.createdAt === 'string' &&
  typeof value.seen === 'boolean' &&
  (value.senderId === undefined || typeof value.senderId === 'string');

const isMockVillage = (value: unknown): value is MockVillage =>
  isRecord(value) &&
  isVillageId(value.villageId) &&
  (value.ownerNickname === null || typeof value.ownerNickname === 'string') &&
  isRecord(value.main) &&
  isMainKind(value.main.kind) &&
  isLook(value.main.look) &&
  typeof value.main.yaw === 'number' &&
  Array.isArray(value.letters) &&
  value.letters.every(isMockLetter) &&
  (value.scenery === undefined ||
    (Array.isArray(value.scenery) && value.scenery.every(isSceneryPlacement)));

const isMockState = (value: unknown): value is MockState =>
  isRecord(value) &&
  (value.mine === null || isMockVillage(value.mine)) &&
  isMockVillage(value.friend);

const restore = (): MockState => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const saved: unknown = raw === null ? null : JSON.parse(raw);
    if (isMockState(saved)) return saved;
  } catch {
    // 읽지 못하면 처음 마을로 시작한다.
  }
  return seed();
};

export const mockVillages = restore();

export const saveMockVillages = (): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(mockVillages));
  } catch {
    // 저장하지 못하면 새로고침할 때 처음 마을로 돌아간다.
  }
};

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
  scenery: village.scenery ?? [],
  letterCount: village.letters.length,
  opensAt: OPENS_AT,
  closesAt: CLOSES_AT,
});
