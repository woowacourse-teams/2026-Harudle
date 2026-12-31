import { isRecord } from '../../shared/utils';
import type { VillageId } from './api/types';
import type { Draft } from './flow/friendFlow';

const DRAFT_KEY = 'harudle.santa-village-draft';

export const LOGIN_HISTORY_KEY = 'harudle.has-completed-oauth';

// 로그인 기록이 없는 사람에게 authFetch를 부르면 홈으로 보내 버리므로 회원 요청 전에 먼저 확인한다.
export const hasLoginHistory = (): boolean => {
  try {
    return localStorage.getItem(LOGIN_HISTORY_KEY) !== null;
  } catch {
    return false;
  }
};

const LOGIN_WAIT_MS = 30 * 60_000;

export interface KeptDraft {
  readonly draft: Draft;
  // 가입 창에서 약관에 동의하고 로그인하러 갔다. 돌아오면 바로 만화를 그린다.
  readonly afterLogin: boolean;
}

interface StoredDraft extends KeptDraft {
  readonly villageId: string;
  // 로그인하기 전에 쓴 글은 null이다. 로그인하고 돌아온 회원이 읽으면 그 회원의 ID를 붙인다.
  readonly memberId: string | null;
  readonly expiresAt: number;
}

const isDraft = (value: unknown): value is Draft =>
  isRecord(value) &&
  typeof value.senderName === 'string' &&
  typeof value.story === 'string' &&
  (value.idempotencyKey === null || typeof value.idempotencyKey === 'string');

const isStoredDraft = (value: unknown): value is StoredDraft =>
  isRecord(value) &&
  typeof value.villageId === 'string' &&
  (value.memberId === null || typeof value.memberId === 'string') &&
  typeof value.expiresAt === 'number' &&
  typeof value.afterLogin === 'boolean' &&
  isDraft(value.draft);

const store = (value: StoredDraft): void => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
  } catch {
    // 글을 남기지 못하면 돌아온 뒤 다시 쓴다.
  }
};

// 카카오 로그인이 새 탭에서 돌아와도 이어 쓰도록 localStorage에 30분 남긴다.
export const keepDraftForLogin = (
  villageId: VillageId,
  draft: Draft,
  now: number = Date.now(),
): void =>
  store({
    villageId,
    memberId: null,
    draft,
    afterLogin: true,
    expiresAt: now + LOGIN_WAIT_MS,
  });

// 오늘 만들 수 있는 만화를 다 썼으면 내일 하루 동안 이어 쓰도록 내일이 끝날 때까지 글을 남겨 둔다.
export const keepDraftUntilTomorrow = (
  villageId: VillageId,
  memberId: string,
  draft: Draft,
  now: number = Date.now(),
): void => {
  const endOfTomorrow = new Date(now);
  endOfTomorrow.setHours(48, 0, 0, 0);
  store({
    villageId,
    memberId,
    draft,
    afterLogin: false,
    expiresAt: endOfTomorrow.getTime(),
  });
};

// 서버가 만화 요청을 받았는지 모르는 동안 글과 키를 남긴다. 새로고침한 뒤 같은 이야기로 다시 그려도 만화를 한 번만 만든다.
export const keepRequestedDraft = (
  villageId: VillageId,
  memberId: string,
  draft: Draft,
  now: number = Date.now(),
): void =>
  store({
    villageId,
    memberId,
    draft,
    afterLogin: false,
    expiresAt: now + LOGIN_WAIT_MS,
  });

export const dropDraft = (): void => {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // 지우지 못한 글은 기한이 지나면 무시된다.
  }
};

// 기한이 지났거나 읽을 수 없는 글, 다른 회원이나 로그아웃한 회원의 글은 지운다.
// 다른 마을의 글은 그 마을에서 이어 쓰도록 둔다. memberId는 로그인하지 않았으면 null이다.
export const readDraft = (
  villageId: VillageId,
  memberId: string | null,
  now: number = Date.now(),
): KeptDraft | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    if (
      !isStoredDraft(value) ||
      value.expiresAt <= now ||
      (value.memberId !== null && value.memberId !== memberId)
    ) {
      dropDraft();
      return null;
    }
    if (value.villageId !== villageId) return null;
    if (value.memberId === null && memberId !== null)
      store({ ...value, memberId });
    return { draft: value.draft, afterLogin: value.afterLogin };
  } catch {
    dropDraft();
    return null;
  }
};

const DAY_MS = 86_400_000;

export const daysUntil = (iso: string, now: number = Date.now()): number =>
  Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY_MS));
