import { beforeEach, describe, expect, it } from '@jest/globals';
import { isVillageId, type VillageId } from './api/types';
import {
  dropDraft,
  keepDraftForLogin,
  keepDraftUntilTomorrow,
  readDraft,
} from './session';

const villageIdOf = (value: string): VillageId => {
  if (!isVillageId(value)) throw new Error('마을 ID 형식이 잘못됐어요.');
  return value;
};
const VILLAGE = villageIdOf('5a17a000-0000-4000-8000-000000000002');
const OTHER = villageIdOf('5a17a000-0000-4000-8000-000000000001');
const draft = { senderName: '유나', story: '첫눈 오던 날 같이 만든 눈사람' };
const MINUTE = 60_000;

beforeEach((): void => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('산타마을 편지 글 보관', () => {
  it('로그인하러 간 글은 새 탭에서도 30분 안에 다시 읽는다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    sessionStorage.clear();
    expect(readDraft(VILLAGE, 29 * MINUTE)).toEqual({
      draft,
      afterLogin: true,
    });
  });

  it('30분이 지난 글은 버리고 저장소에서도 지운다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    expect(readDraft(VILLAGE, 30 * MINUTE)).toBeNull();
    expect(localStorage.getItem('harudle.santa-village-draft')).toBeNull();
  });

  it('오늘 횟수를 다 쓴 글은 자정 전까지 남고 자정이 지나면 버린다', () => {
    const evening = new Date(2026, 11, 9, 23, 50).getTime();
    keepDraftUntilTomorrow(VILLAGE, draft, evening);
    expect(readDraft(VILLAGE, evening + 9 * MINUTE)).toEqual({
      draft,
      afterLogin: false,
    });
    expect(readDraft(VILLAGE, evening + 10 * MINUTE)).toBeNull();
  });

  it('다른 마을의 글은 꺼내지 않고 그 마을을 위해 남겨 둔다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    expect(readDraft(OTHER, 1)).toBeNull();
    expect(readDraft(VILLAGE, 1)).not.toBeNull();
  });

  it('읽을 수 없는 글은 지운다', () => {
    localStorage.setItem('harudle.santa-village-draft', '{"villageId":1}');
    expect(readDraft(VILLAGE)).toBeNull();
    expect(localStorage.getItem('harudle.santa-village-draft')).toBeNull();
  });

  it('보낸 뒤 지운 글은 다시 나오지 않는다', () => {
    keepDraftForLogin(VILLAGE, draft, 0);
    dropDraft();
    expect(readDraft(VILLAGE, 1)).toBeNull();
  });
});
