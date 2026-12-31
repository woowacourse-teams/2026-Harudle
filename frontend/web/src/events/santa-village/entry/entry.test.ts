import { describe, expect, it } from '@jest/globals';
import {
  isLetterId,
  isVillageId,
  type LetterId,
  type Mailbox,
  type SealedLetter,
  type Village,
  type VillageId,
} from '../api/types';
import {
  bandText,
  cardText,
  entryTarget,
  INVITE,
  isSantaVillageEventActive,
  shownFold,
  toEntryState,
  type EntryState,
} from './entry';

const villageIdOf = (value: string): VillageId => {
  if (!isVillageId(value)) throw new Error('마을 ID 형식이 잘못됐어요.');
  return value;
};
const VILLAGE_ID = villageIdOf('5a17a000-0000-4000-8000-000000000001');
const letterIdOf = (value: string): LetterId => {
  if (!isLetterId(value)) throw new Error('편지 ID 형식이 잘못됐어요.');
  return value;
};

const village = (letterCount: number): Village => ({
  villageId: VILLAGE_ID,
  ownerNickname: '유나',
  main: { kind: 'teddy', look: {}, yaw: 0 },
  pieces: [],
  letterCount,
  opensAt: '2026-12-25T00:00:00+09:00',
  closesAt: '2026-12-31T23:59:59+09:00',
});

const sealed = (isNew: boolean): SealedLetter => ({
  letterId: letterIdOf('5a17a000-0000-4000-8000-000000000101'),
  senderName: '하준',
  title: null,
  kind: 'gifts',
  look: {},
  isNew,
  createdAt: '2026-12-10T00:00:00+09:00',
  comic: null,
});

const waitingMailbox = (newCount: number, total: number): Mailbox => ({
  opened: false,
  opensAt: '2026-12-25T00:00:00+09:00',
  letters: Array.from({ length: total }, (_, index) =>
    sealed(index < newCount),
  ),
});

const openedMailbox: Mailbox = {
  opened: true,
  opensAt: '2026-12-25T00:00:00+09:00',
  letters: [],
};

describe('산타마을 홈 카드 상태', () => {
  it('마을이 없으면 만들기를 권한다', () => {
    expect(toEntryState(null)).toEqual(INVITE);
  });

  it('편지가 열리기 전에는 새 편지 수와 받은 편지 수를 센다', () => {
    expect(
      toEntryState({ village: village(6), mailbox: waitingMailbox(2, 6) }),
    ).toEqual({
      kind: 'waiting',
      villageId: VILLAGE_ID,
      letterCount: 6,
      newCount: 2,
    });
  });

  it('편지함을 모르면 주인 상태로 두고 띠를 숨기지 않는다', () => {
    const state = toEntryState({ village: village(6), mailbox: null });
    expect(state).toEqual({ kind: 'mailboxUnknown', villageId: VILLAGE_ID });
    expect(cardText(state, true).line).toBe('편지함을 확인해 보세요');
    expect(bandText(state, true)).toEqual({
      title: '내 산타마을',
      line: '편지함을 확인해 보세요',
    });
    expect(shownFold('hidden', state)).toBe('band');
  });

  it('편지함이 열렸으면 개봉 상태다', () => {
    expect(
      toEntryState({ village: village(6), mailbox: openedMailbox }),
    ).toEqual({ kind: 'opened', villageId: VILLAGE_ID });
  });
});

describe('산타마을 홈 카드 문구', () => {
  const waiting = (newCount: number, letterCount: number): EntryState => ({
    kind: 'waiting',
    villageId: VILLAGE_ID,
    letterCount,
    newCount,
  });

  it('새 편지가 있으면 새 편지 수를, 없으면 쌓인 편지 수를 보여 준다', () => {
    expect(cardText(waiting(2, 6), true).line).toBe('새 편지 2통이 왔어요');
    expect(cardText(waiting(0, 6), true).line).toBe('편지 6통이 쌓였어요');
    expect(bandText(waiting(2, 6), true)).toEqual({
      title: '내 산타마을',
      line: '새 편지 2통',
    });
    expect(bandText(waiting(0, 6), true).line).toBe('편지 6통');
  });

  it('웹에서는 앱에서 만들라고 안내한다', () => {
    expect(cardText(INVITE, true).cta).toBe('마을 만들기');
    expect(cardText(INVITE, false).cta).toBe('앱에서 마을 만들기');
  });

  it('편지가 열리면 열렸다고 알린다', () => {
    const opened: EntryState = { kind: 'opened', villageId: VILLAGE_ID };
    expect(cardText(opened, true).line).toBe('네컷 편지가 열렸어요');
    expect(bandText(opened, true).line).toBe('편지가 열렸어요');
  });
});

describe('산타마을 홈 카드가 보내는 곳', () => {
  it('앱에서 마을이 없으면 만들기 화면으로, 웹에서는 설치 안내로 보낸다', () => {
    expect(entryTarget(INVITE, true)).toEqual({
      kind: 'link',
      to: '/village/new',
    });
    expect(entryTarget(INVITE, false)).toEqual({ kind: 'installSheet' });
  });

  it('마을이 있으면 웹에서도 내 마을로 보낸다', () => {
    expect(
      entryTarget({ kind: 'opened', villageId: VILLAGE_ID }, false),
    ).toEqual({ kind: 'link', to: `/village/${VILLAGE_ID}` });
  });
});

describe('산타마을 홈 카드 접기', () => {
  it('마을이 없는 사람은 띠까지 숨길 수 있다', () => {
    expect(shownFold('hidden', INVITE)).toBe('hidden');
  });

  it('마을 주인은 숨겨도 띠로 남는다', () => {
    expect(shownFold('hidden', { kind: 'opened', villageId: VILLAGE_ID })).toBe(
      'band',
    );
  });
});

describe('산타마을 이벤트 기간', () => {
  it('한국 시간 12월 31일 23시 59분까지 보여 준다', () => {
    expect(
      isSantaVillageEventActive(new Date('2026-12-31T23:59:59+09:00')),
    ).toBe(true);
    expect(
      isSantaVillageEventActive(new Date('2027-01-01T00:00:00+09:00')),
    ).toBe(false);
  });
});
