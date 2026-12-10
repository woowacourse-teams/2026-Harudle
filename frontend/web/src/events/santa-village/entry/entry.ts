import type { Mailbox, Village, VillageId } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';

const COPY = SANTA_VILLAGE_COPY.entry;

const EVENT_ENDS_AT = Date.parse('2027-01-01T00:00:00+09:00');

// 마을이 없는 사람의 카드에도 남은 날을 보여 주려고 편지함이 열리는 날을 여기에도 둔다.
export const MAILBOX_OPENS_AT = '2026-12-25T00:00:00+09:00';

export const isSantaVillageEventActive = (now: Date): boolean =>
  now.getTime() < EVENT_ENDS_AT;

export type EntryState =
  | { readonly kind: 'invite' }
  | {
      readonly kind: 'waiting';
      readonly villageId: VillageId;
      readonly letterCount: number;
      readonly newCount: number;
    }
  | { readonly kind: 'opened'; readonly villageId: VillageId }
  // 마을은 있는데 편지함을 읽지 못했다. 주인이므로 마을이 없는 카드로 바꾸지 않는다.
  | { readonly kind: 'mailboxUnknown'; readonly villageId: VillageId };

export const INVITE: EntryState = { kind: 'invite' };

export interface MyVillage {
  readonly village: Village;
  readonly mailbox: Mailbox | null;
}

export const toEntryState = (mine: MyVillage | null): EntryState => {
  if (!mine) return INVITE;
  const { village, mailbox } = mine;
  if (!mailbox) return { kind: 'mailboxUnknown', villageId: village.villageId };
  if (mailbox.opened) return { kind: 'opened', villageId: village.villageId };
  return {
    kind: 'waiting',
    villageId: village.villageId,
    letterCount: village.letterCount,
    newCount: mailbox.letters.filter((letter): boolean => letter.isNew).length,
  };
};

export type EntryTarget =
  | { readonly kind: 'link'; readonly to: string }
  | { readonly kind: 'installSheet' };

// 마을은 앱에서만 만든다. 웹에서 마을이 없는 사람에게는 앱 설치를 안내하고, 이미 만든 사람은 마을로 보낸다.
export const entryTarget = (state: EntryState, inApp: boolean): EntryTarget => {
  if (state.kind !== 'invite')
    return { kind: 'link', to: `/village/${state.villageId}` };
  return inApp
    ? { kind: 'link', to: '/village/new' }
    : { kind: 'installSheet' };
};

export type Fold = 'card' | 'band' | 'hidden';

// 마을 주인에게 띠는 편지함으로 돌아가는 길이라 끝까지 숨기지 않는다.
export const canHide = (state: EntryState): boolean => state.kind === 'invite';

export const shownFold = (stored: Fold, state: EntryState): Fold =>
  stored === 'hidden' && !canHide(state) ? 'band' : stored;

export interface EntryText {
  readonly title: string;
  readonly line: string;
}

export interface CardText extends EntryText {
  readonly cta: string;
}

export const cardText = (state: EntryState, inApp: boolean): CardText => {
  switch (state.kind) {
    case 'invite':
      return {
        title: COPY.title,
        line: COPY.invite,
        cta: inApp ? COPY.create : COPY.createInApp,
      };
    case 'waiting':
      return {
        title: COPY.title,
        line: state.newCount
          ? COPY.newLetters(state.newCount)
          : state.letterCount
            ? COPY.letters(state.letterCount)
            : COPY.noLetters,
        cta: COPY.view,
      };
    case 'opened':
      return { title: COPY.title, line: COPY.opened, cta: COPY.view };
    case 'mailboxUnknown':
      return { title: COPY.title, line: COPY.checkMailbox, cta: COPY.view };
  }
};

export const bandText = (state: EntryState, inApp: boolean): EntryText => {
  switch (state.kind) {
    case 'invite':
      return {
        title: inApp ? COPY.band.create : COPY.createInApp,
        line: COPY.invite,
      };
    case 'waiting':
      return {
        title: COPY.band.mine,
        line: state.newCount
          ? COPY.band.newLetters(state.newCount)
          : COPY.band.letters(state.letterCount),
      };
    case 'opened':
      return { title: COPY.band.mine, line: COPY.band.opened };
    case 'mailboxUnknown':
      return { title: COPY.band.mine, line: COPY.checkMailbox };
  }
};
