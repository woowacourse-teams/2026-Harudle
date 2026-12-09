import type { VillageId } from './api/types';
import type { Draft } from './flow/friendFlow';

const DRAFT_KEY = 'harudle.santa-village-draft';

// 로그인 기록이 없는 사람에게 authFetch를 부르면 홈으로 보내 버리므로 회원 요청 전에 먼저 확인한다.
export const hasLoginHistory = (): boolean => {
  try {
    return localStorage.getItem('harudle.has-completed-oauth') !== null;
  } catch {
    return false;
  }
};

interface StoredDraft extends Draft {
  readonly villageId: string;
}

const isStoredDraft = (value: unknown): value is StoredDraft =>
  typeof value === 'object' &&
  value !== null &&
  'villageId' in value &&
  typeof value.villageId === 'string' &&
  'senderName' in value &&
  typeof value.senderName === 'string' &&
  'story' in value &&
  typeof value.story === 'string';

// 가입하러 가는 동안 친구가 쓴 글을 이 탭에만 남긴다.
export const keepDraft = (villageId: VillageId, draft: Draft): void => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ villageId, ...draft }));
  } catch {
    // 글을 남기지 못하면 돌아온 뒤 다시 쓴다.
  }
};

export const takeDraft = (villageId: VillageId): Draft | null => {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    sessionStorage.removeItem(DRAFT_KEY);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return isStoredDraft(value) && value.villageId === villageId
      ? { senderName: value.senderName, story: value.story }
      : null;
  } catch {
    return null;
  }
};

const DAY_MS = 86_400_000;

export const daysUntil = (iso: string, now: number = Date.now()): number =>
  Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY_MS));
