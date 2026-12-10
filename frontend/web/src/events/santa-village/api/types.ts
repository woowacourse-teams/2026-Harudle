declare const villageIdBrand: unique symbol;
declare const letterIdBrand: unique symbol;
declare const sceneryKeyBrand: unique symbol;

export type VillageId = string & { readonly [villageIdBrand]: true };
export type LetterId = string & { readonly [letterIdBrand]: true };
export type SceneryKey = string & { readonly [sceneryKeyBrand]: true };

export const MAIN_KINDS = [
  'tree',
  'snowman',
  'mailbox',
  'teddy',
  'santa',
] as const;
export type MainKind = (typeof MAIN_KINDS)[number];

export const PIECE_KINDS = [
  'cabin',
  'cottage',
  'workshop',
  'gingerhouse',
  'tree',
  'fir',
  'snowman',
  'lamp',
  'gifts',
  'reindeer',
  'santa',
  'sleigh',
  'fence',
  'sign',
  'drift',
  'teddy',
  'gingerbread',
  'horse',
  'well',
  'globe',
  'cake',
  'chimney',
  'candycane',
  'cocoa',
  'cat',
  'dog',
  'penguin',
  'lollipop',
] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

export const PIECE_SIZES = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type PieceSize = (typeof PIECE_SIZES)[number];

export type LookValue = string | boolean | number;
export type Look = Readonly<Record<string, LookValue>>;

export interface Placement {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface MainPiece {
  readonly kind: MainKind;
  readonly look: Look;
  readonly yaw: number;
}

export interface PieceChoice {
  readonly kind: PieceKind;
  readonly look: Look;
  readonly size: PieceSize;
}

export interface VillagePiece extends PieceChoice {
  readonly letterId: LetterId;
  readonly senderName: string;
  readonly placement: Placement;
}

// 처음부터 있던 조각(기본 풍경) 가운데 주인이 옮긴 것의 자리다. 어떤 key가 어떤 조각인지는 장면만 안다.
export interface SceneryPlacement {
  readonly key: SceneryKey;
  readonly placement: Placement;
}

export interface Village {
  readonly villageId: VillageId;
  readonly ownerNickname: string | null;
  readonly main: MainPiece;
  readonly pieces: readonly VillagePiece[];
  readonly scenery: readonly SceneryPlacement[];
  readonly letterCount: number;
  readonly opensAt: string;
  readonly closesAt: string;
}

export interface VillageResponse extends Omit<Village, 'scenery'> {
  readonly scenery?: readonly SceneryPlacement[];
}

interface LetterBase {
  readonly letterId: LetterId;
  readonly senderName: string;
  readonly title: string | null;
  readonly kind: PieceKind;
  readonly look: Look;
  readonly isNew: boolean;
  readonly createdAt: string;
}

export interface Comic {
  readonly imageUrl: string;
  readonly imageUrlExpiresAt: string;
}

export interface SealedLetter extends LetterBase {
  readonly comic: null;
}

// 서버가 그림 주소를 받지 못한 편지는 열린 뒤에도 comic이 null이다.
export interface OpenedLetter extends LetterBase {
  readonly comic: Comic | null;
}

export type Mailbox =
  | {
      readonly opened: false;
      readonly opensAt: string;
      readonly letters: readonly SealedLetter[];
    }
  | {
      readonly opened: true;
      readonly opensAt: string;
      readonly letters: readonly OpenedLetter[];
    };

export interface SendLetterRequest {
  readonly senderName: string;
  readonly generationId: string;
  readonly piece: PieceChoice & { readonly placement: Placement };
}

export interface SendLetterResponse {
  readonly letterId: LetterId;
  readonly piece: VillagePiece;
}

// 같은 만화로 다시 보내면 서버는 처음 만든 편지를 200으로 돌려준다.
export interface SentLetter extends SendLetterResponse {
  readonly created: boolean;
}

export interface VillagePatch {
  readonly main?: MainPiece;
  readonly placements?: readonly {
    readonly letterId: LetterId;
    readonly placement: Placement;
  }[];
  readonly scenery?: readonly SceneryPlacement[];
}

// 하루 한 통 제한만 따진다. 마감이나 300통 상한은 보내기에서 거절한다.
export interface LetterAllowance {
  readonly canSendToday: boolean;
}

// 앱이 사진첩에 저장할 수 있게 올린 마을 사진이다. 주소는 expiresAt까지만 열린다.
export interface UploadedPhoto {
  readonly imageUrl: string;
  readonly expiresAt: string;
}

export const SANTA_VILLAGE_ERROR = {
  NOT_FOUND: 'SANTA_VILLAGE_NOT_FOUND',
  ALREADY_EXISTS: 'SANTA_VILLAGE_ALREADY_EXISTS',
  LETTER_NOT_FOUND: 'SANTA_VILLAGE_LETTER_NOT_FOUND',
  COMIC_NOT_READY: 'SANTA_VILLAGE_COMIC_NOT_READY',
  OWN_VILLAGE: 'SANTA_VILLAGE_OWN_VILLAGE',
  CLOSED: 'SANTA_VILLAGE_CLOSED',
  FULL: 'SANTA_VILLAGE_FULL',
  COMIC_ALREADY_SENT: 'SANTA_VILLAGE_COMIC_ALREADY_SENT',
  BLOCKED: 'SANTA_VILLAGE_BLOCKED',
  DAILY_LETTER_LIMIT: 'SANTA_VILLAGE_DAILY_LETTER_LIMIT',
  PHOTO_INVALID: 'SANTA_VILLAGE_PHOTO_INVALID',
  PHOTO_UNAVAILABLE: 'SANTA_VILLAGE_PHOTO_UNAVAILABLE',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isOneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown): value is T =>
    values.some((item): boolean => item === value);

export const isVillageId = (value: unknown): value is VillageId =>
  typeof value === 'string' && UUID.test(value);

export const isLetterId = (value: unknown): value is LetterId =>
  typeof value === 'string' && UUID.test(value);

const SCENERY_KEY = /^[a-z][a-z0-9-]{0,23}$/;

export const isSceneryKey = (value: unknown): value is SceneryKey =>
  typeof value === 'string' && SCENERY_KEY.test(value);

export const isMainKind = isOneOf(MAIN_KINDS);
export const isPieceKind = isOneOf(PIECE_KINDS);
const isPieceSize = isOneOf(PIECE_SIZES);

const LOOK_KEY = /^[a-z]{1,12}$/;

export const isLook = (value: unknown): value is Look =>
  isRecord(value) &&
  Object.keys(value).length <= 6 &&
  Object.entries(value).every(
    ([key, item]): boolean =>
      LOOK_KEY.test(key) &&
      (typeof item === 'boolean' ||
        isFiniteNumber(item) ||
        (typeof item === 'string' && item.length <= 16)),
  );

const isPlacement = (value: unknown): value is Placement =>
  isRecord(value) &&
  isFiniteNumber(value.x) &&
  isFiniteNumber(value.z) &&
  isFiniteNumber(value.yaw);

const isMainPiece = (value: unknown): value is MainPiece =>
  isRecord(value) &&
  isMainKind(value.kind) &&
  isLook(value.look) &&
  isFiniteNumber(value.yaw);

const isVillagePiece = (value: unknown): value is VillagePiece =>
  isRecord(value) &&
  isLetterId(value.letterId) &&
  typeof value.senderName === 'string' &&
  isPieceKind(value.kind) &&
  isLook(value.look) &&
  isPieceSize(value.size) &&
  isPlacement(value.placement);

export const isSceneryPlacement = (value: unknown): value is SceneryPlacement =>
  isRecord(value) && isSceneryKey(value.key) && isPlacement(value.placement);

export const isVillageResponse = (value: unknown): value is VillageResponse =>
  isRecord(value) &&
  isVillageId(value.villageId) &&
  (value.ownerNickname === null || typeof value.ownerNickname === 'string') &&
  isMainPiece(value.main) &&
  Array.isArray(value.pieces) &&
  value.pieces.every(isVillagePiece) &&
  (value.scenery === undefined ||
    (Array.isArray(value.scenery) &&
      value.scenery.every(isSceneryPlacement))) &&
  isFiniteNumber(value.letterCount) &&
  typeof value.opensAt === 'string' &&
  typeof value.closesAt === 'string';

// scenery가 없는 응답은 옮긴 조각이 없는 마을로 본다.
export const fromVillageResponse = ({
  scenery = [],
  ...village
}: VillageResponse): Village => ({ ...village, scenery });

const isComic = (value: unknown): value is Comic =>
  isRecord(value) &&
  typeof value.imageUrl === 'string' &&
  typeof value.imageUrlExpiresAt === 'string';

const isLetterBase = (value: unknown): value is LetterBase =>
  isRecord(value) &&
  isLetterId(value.letterId) &&
  typeof value.senderName === 'string' &&
  (value.title === null || typeof value.title === 'string') &&
  isPieceKind(value.kind) &&
  isLook(value.look) &&
  typeof value.isNew === 'boolean' &&
  typeof value.createdAt === 'string';

const isSealedLetter = (value: unknown): value is SealedLetter =>
  isLetterBase(value) && isRecord(value) && value.comic === null;

const isOpenedLetter = (value: unknown): value is OpenedLetter =>
  isLetterBase(value) &&
  isRecord(value) &&
  (value.comic === null || isComic(value.comic));

export const isMailbox = (value: unknown): value is Mailbox =>
  isRecord(value) &&
  typeof value.opensAt === 'string' &&
  Array.isArray(value.letters) &&
  ((value.opened === false && value.letters.every(isSealedLetter)) ||
    (value.opened === true && value.letters.every(isOpenedLetter)));

export const isSendLetterResponse = (
  value: unknown,
): value is SendLetterResponse =>
  isRecord(value) && isLetterId(value.letterId) && isVillagePiece(value.piece);

export const isLetterAllowance = (value: unknown): value is LetterAllowance =>
  isRecord(value) && typeof value.canSendToday === 'boolean';

export const isUploadedPhoto = (value: unknown): value is UploadedPhoto =>
  isRecord(value) &&
  typeof value.imageUrl === 'string' &&
  value.imageUrl.startsWith('https://') &&
  typeof value.expiresAt === 'string';
