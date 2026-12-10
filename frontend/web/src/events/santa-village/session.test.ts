import { beforeEach, describe, expect, it } from '@jest/globals';
import { isVillageId, type VillageId } from './api/types';
import {
  dropDraft,
  keepDraftForLogin,
  keepDraftUntilTomorrow,
  keepRequestedDraft,
  readDraft,
} from './session';

const villageIdOf = (value: string): VillageId => {
  if (!isVillageId(value)) throw new Error('마을 ID 형식이 잘못됐어요.');
  return value;
};
const VILLAGE = villageIdOf('5a17a000-0000-4000-8000-000000000002');
const OTHER = villageIdOf('5a17a000-0000-4000-8000-000000000001');
const ME = 'member-a';
const NEXT = 'member-b';
const draft = {
  senderName: '유나',
  story: '첫눈 오던 날 같이 만든 눈사람',
  idempotencyKey: null,
};
const MINUTE = 60_000;
const stored = (): string | null =>
  localStorage.getItem('harudle.santa-village-draft');

beforeEach((): void => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('산타마을 편지 글 보관', () => {
  it('로그인하러 간 글은 새 탭에서도 30분 안에 다시 읽는다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    sessionStorage.clear();
    expect(readDraft(VILLAGE, ME, 29 * MINUTE)).toEqual({
      draft,
      afterLogin: true,
    });
  });

  it('30분이 지난 글은 버리고 저장소에서도 지운다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    expect(readDraft(VILLAGE, ME, 30 * MINUTE)).toBeNull();
    expect(stored()).toBeNull();
  });

  it('오늘 횟수를 다 쓴 글은 내일 다시 와도 이어 쓰고 내일이 지나면 버린다', () => {
    const evening = new Date(2026, 11, 9, 23, 50).getTime();
    keepDraftUntilTomorrow(VILLAGE, ME, draft, evening);
    const tomorrowMorning = new Date(2026, 11, 10, 9, 0).getTime();
    expect(readDraft(VILLAGE, ME, tomorrowMorning)).toEqual({
      draft,
      afterLogin: false,
    });
    const dayAfter = new Date(2026, 11, 11, 0, 0).getTime();
    expect(readDraft(VILLAGE, ME, dayAfter)).toBeNull();
  });

  it('다른 마을의 글은 꺼내지 않고 그 마을을 위해 남겨 둔다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    expect(readDraft(OTHER, null, 1)).toBeNull();
    expect(readDraft(VILLAGE, null, 1)).not.toBeNull();
  });

  it('읽을 수 없는 글은 지운다', () => {
    localStorage.setItem('harudle.santa-village-draft', '{"villageId":1}');
    expect(readDraft(VILLAGE, ME)).toBeNull();
    expect(stored()).toBeNull();
  });

  it('보낸 뒤 지운 글은 다시 나오지 않는다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    dropDraft();
    expect(readDraft(VILLAGE, ME, 1)).toBeNull();
  });
});

describe('산타마을 편지 글의 주인', () => {
  it('다른 회원이 남긴 글은 보여 주지 않고 지운다', () => {
    keepDraftUntilTomorrow(VILLAGE, ME, draft, 0);
    expect(readDraft(VILLAGE, NEXT, 1)).toBeNull();
    expect(stored()).toBeNull();
    expect(readDraft(VILLAGE, ME, 1)).toBeNull();
  });

  it('로그인하기 전에 쓴 글은 로그인하고 돌아온 회원의 글이 된다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    expect(readDraft(VILLAGE, ME, 1)).not.toBeNull();
    expect(readDraft(VILLAGE, NEXT, 2)).toBeNull();
  });

  it('로그아웃하면 그 회원의 글을 보여 주지 않고 지운다', () => {
    keepDraftUntilTomorrow(VILLAGE, ME, draft, 0);
    expect(readDraft(VILLAGE, null, 1)).toBeNull();
    expect(stored()).toBeNull();
  });

  it('만화 요청의 결과를 모르는 글은 멱등성 키와 함께 30분 남는다', () => {
    const requested = { ...draft, idempotencyKey: 'key-1' };
    keepRequestedDraft(VILLAGE, ME, requested, 0);
    expect(readDraft(VILLAGE, ME, 29 * MINUTE)).toEqual({
      draft: requested,
      afterLogin: false,
    });
    expect(readDraft(VILLAGE, ME, 30 * MINUTE)).toBeNull();
  });
});
