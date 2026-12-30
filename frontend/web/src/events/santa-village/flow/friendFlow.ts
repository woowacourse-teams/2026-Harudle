import type { PieceChoice, Placement } from '../api/types';

export interface DraftText {
  readonly senderName: string;
  readonly story: string;
}

export interface Draft extends DraftText {
  // 이 이야기로 보낸 만화 요청의 키다. 서버가 받았는지 모르는 동안 다시 그리면 같은 키를 보내
  // 만화를 한 번만 만든다. 아직 보내지 않았거나 서버가 받은 뒤에는 null이다.
  readonly idempotencyKey: string | null;
}

export interface FinishedComic {
  readonly generationId: string;
  readonly title: string;
  readonly imageUrl: string;
}

export type ComicJob =
  | { readonly status: 'requesting' }
  | { readonly status: 'drawing'; readonly generationId: string }
  | ({ readonly status: 'ready' } & FinishedComic);

export type PieceStep =
  | { readonly status: 'choosing'; readonly choice: PieceChoice | null }
  | {
      readonly status: 'placed';
      readonly choice: PieceChoice;
      readonly placement: Placement;
    };

// generation은 오늘 만들 수 있는 만화를 다 쓴 것이고, dailyLetter는 오늘 이 마을에 이미 편지를 보낸 것이다.
export type LimitReason = 'generation' | 'dailyLetter';

// 두 이유가 겹치면 이 마을에 보낸 것을 알린다. remaining이 null이면 확인하지 못한 것이라 막지 않는다.
export const limitOf = (
  canSend: boolean,
  remaining: number | null,
): LimitReason | null =>
  !canSend ? 'dailyLetter' : remaining === 0 ? 'generation' : null;

export type FriendState =
  | { readonly step: 'browsing' }
  | {
      readonly step: 'writing';
      readonly draft: Draft;
      readonly error: string | null;
    }
  | { readonly step: 'joining'; readonly draft: Draft }
  | {
      readonly step: 'making';
      readonly draft: Draft;
      readonly startedAt: number;
      readonly comic: ComicJob;
      readonly piece: PieceStep;
      readonly error: string | null;
      // 그만두기 전에 오늘 횟수가 빠진다고 알리는 중이다.
      readonly confirmingCancel: boolean;
    }
  | {
      readonly step: 'sending';
      readonly draft: Draft;
      readonly startedAt: number;
      readonly comic: FinishedComic;
      readonly choice: PieceChoice;
      readonly placement: Placement;
    }
  | {
      readonly step: 'sent';
      readonly senderName: string;
      readonly comic: FinishedComic;
    }
  // 다시 보내도 받아 주지 않는 오류로 편지 쓰기를 끝냈다.
  | { readonly step: 'stopped'; readonly message: string }
  // 오늘은 더 쓸 수 없다. 쓰던 글이 있으면 내일까지 남긴다.
  | {
      readonly step: 'limited';
      readonly reason: LimitReason;
      readonly draft: Draft | null;
    };

export type FriendEvent =
  | { readonly type: 'write'; readonly draft: Draft }
  | { readonly type: 'closeSheet' }
  | {
      readonly type: 'submit';
      readonly text: DraftText;
      readonly loggedIn: boolean;
      readonly idempotencyKey: string;
      readonly at: number;
    }
  | { readonly type: 'backToWriting' }
  | {
      readonly type: 'resume';
      readonly draft: Draft;
      // 남긴 글에 키가 없을 때 쓴다.
      readonly idempotencyKey: string;
      readonly at: number;
    }
  // 가입 창에서 약관 동의를 요청한 글이다. 동의가 끝났을 때 아직 그 글의 가입 창이면 그린다.
  | {
      readonly type: 'termsAccepted';
      readonly draft: Draft;
      readonly idempotencyKey: string;
      readonly at: number;
    }
  | { readonly type: 'generationAccepted'; readonly generationId: string }
  | { readonly type: 'generationSucceeded'; readonly comic: FinishedComic }
  | { readonly type: 'generationFailed'; readonly message: string }
  | { readonly type: 'termsRequired' }
  | { readonly type: 'choosePiece'; readonly choice: PieceChoice }
  | { readonly type: 'unchoosePiece' }
  | { readonly type: 'place'; readonly placement: Placement }
  | { readonly type: 'sendSucceeded' }
  | {
      readonly type: 'sendFailed';
      readonly message: string;
      readonly final: boolean;
    }
  | {
      readonly type: 'limitReached';
      readonly reason: LimitReason;
      readonly draft: Draft | null;
    }
  | { readonly type: 'askCancel' }
  | { readonly type: 'keepMaking' }
  | { readonly type: 'cancel' }
  | { readonly type: 'closeSent' }
  | { readonly type: 'closeNotice' };

export const INITIAL_FRIEND_STATE: FriendState = { step: 'browsing' };

// 이야기가 그대로면 앞서 보낸 요청의 키를 이어 쓰고, 바뀌었으면 새 만화이므로 새 키를 쓴다.
const keyFor = (draft: Draft, text: DraftText, freshKey: string): Draft => ({
  ...text,
  idempotencyKey:
    draft.idempotencyKey !== null && draft.story === text.story
      ? draft.idempotencyKey
      : freshKey,
});

const startMaking = (
  draft: Draft,
  freshKey: string,
  startedAt: number,
): FriendState => ({
  step: 'making',
  draft: { ...draft, idempotencyKey: draft.idempotencyKey ?? freshKey },
  startedAt,
  comic: { status: 'requesting' },
  piece: { status: 'choosing', choice: null },
  error: null,
  confirmingCancel: false,
});

// 만화와 조각이 모두 준비되면 바로 보낸다. 어느 쪽이 먼저 끝나도 같은 규칙으로 넘어간다.
const sendWhenReady = (
  state: Extract<FriendState, { step: 'making' }>,
): FriendState =>
  state.comic.status === 'ready' && state.piece.status === 'placed'
    ? {
        step: 'sending',
        draft: state.draft,
        startedAt: state.startedAt,
        comic: {
          generationId: state.comic.generationId,
          title: state.comic.title,
          imageUrl: state.comic.imageUrl,
        },
        choice: state.piece.choice,
        placement: state.piece.placement,
      }
    : state;

export const friendReducer = (
  state: FriendState,
  event: FriendEvent,
): FriendState => {
  switch (event.type) {
    case 'write':
      return state.step === 'browsing'
        ? { step: 'writing', draft: event.draft, error: null }
        : state;
    case 'closeSheet':
      return state.step === 'writing' ? { step: 'browsing' } : state;
    case 'submit': {
      if (state.step !== 'writing') return state;
      const draft = keyFor(state.draft, event.text, event.idempotencyKey);
      return event.loggedIn
        ? startMaking(draft, event.idempotencyKey, event.at)
        : { step: 'joining', draft };
    }
    case 'backToWriting':
      return state.step === 'joining'
        ? { step: 'writing', draft: state.draft, error: null }
        : state;
    // 로그인하고 돌아왔다.
    case 'resume':
      return state.step === 'browsing'
        ? startMaking(event.draft, event.idempotencyKey, event.at)
        : state;
    // 동의를 기다리는 사이 글로 돌아갔거나 편지지를 닫았으면 늦게 끝난 동의로 그리지 않는다.
    case 'termsAccepted':
      return state.step === 'joining' && state.draft === event.draft
        ? startMaking(event.draft, event.idempotencyKey, event.at)
        : state;
    case 'generationAccepted':
      return state.step === 'making' && state.comic.status === 'requesting'
        ? {
            ...state,
            draft: { ...state.draft, idempotencyKey: null },
            comic: { status: 'drawing', generationId: event.generationId },
          }
        : state;
    case 'generationSucceeded':
      return state.step === 'making' && state.comic.status === 'drawing'
        ? sendWhenReady({
            ...state,
            comic: { status: 'ready', ...event.comic },
          })
        : state;
    case 'generationFailed':
      return state.step === 'making'
        ? { step: 'writing', draft: state.draft, error: event.message }
        : state;
    case 'termsRequired':
      return state.step === 'making'
        ? { step: 'joining', draft: state.draft }
        : state;
    case 'choosePiece':
      return state.step === 'making'
        ? {
            ...state,
            piece: { status: 'choosing', choice: event.choice },
            error: null,
          }
        : state;
    case 'unchoosePiece':
      return state.step === 'making'
        ? { ...state, piece: { status: 'choosing', choice: null } }
        : state;
    case 'place':
      return state.step === 'making' &&
        state.piece.status === 'choosing' &&
        state.piece.choice !== null
        ? sendWhenReady({
            ...state,
            piece: {
              status: 'placed',
              choice: state.piece.choice,
              placement: event.placement,
            },
          })
        : state;
    case 'sendSucceeded':
      return state.step === 'sending'
        ? {
            step: 'sent',
            senderName: state.draft.senderName,
            comic: state.comic,
          }
        : state;
    case 'sendFailed':
      if (state.step !== 'sending') return state;
      return event.final
        ? { step: 'stopped', message: event.message }
        : {
            step: 'making',
            draft: state.draft,
            startedAt: state.startedAt,
            comic: { status: 'ready', ...state.comic },
            piece: { status: 'choosing', choice: state.choice },
            error: event.message,
            confirmingCancel: false,
          };
    case 'limitReached':
      if (state.step === 'browsing')
        return { step: 'limited', reason: event.reason, draft: event.draft };
      if (state.step === 'making')
        return { step: 'limited', reason: event.reason, draft: state.draft };
      // 만화는 이미 그렸으므로 글을 남기지 않고 편지 쓰기를 끝낸다.
      return state.step === 'sending'
        ? { step: 'limited', reason: event.reason, draft: null }
        : state;
    case 'askCancel':
      return state.step === 'making'
        ? { ...state, confirmingCancel: true }
        : state;
    case 'keepMaking':
      return state.step === 'making'
        ? { ...state, confirmingCancel: false }
        : state;
    case 'cancel':
      return state.step === 'making' && state.confirmingCancel
        ? { step: 'browsing' }
        : state;
    case 'closeSent':
      return state.step === 'sent' ? { step: 'browsing' } : state;
    case 'closeNotice':
      return state.step === 'stopped' || state.step === 'limited'
        ? { step: 'browsing' }
        : state;
  }
};
