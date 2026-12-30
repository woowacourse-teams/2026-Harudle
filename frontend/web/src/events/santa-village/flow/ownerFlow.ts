import type { LookValue, MainKind, MainPiece } from '../api/types';
import type { SceneSelection } from '../scene/engine/village';

export interface Shot {
  readonly blob: Blob;
  readonly url: string;
}

// 공유 창은 사진을 기다리지 않고 먼저 열린다. 사진은 창이 뜬 뒤에 만든다.
export type SharePhoto =
  | { readonly status: 'making' }
  | { readonly status: 'ready'; readonly shot: Shot }
  | { readonly status: 'failed' };

export type OwnerState =
  | {
      readonly step: 'creating';
      readonly main: MainPiece;
      readonly saving: boolean;
    }
  | { readonly step: 'viewing' }
  | {
      readonly step: 'editing';
      readonly selection: SceneSelection | null;
      readonly dirty: boolean;
    }
  // 편집한 자리를 서버에 저장하는 중이다. 끝나기 전에는 다시 편집하지 않아 늦게 온 응답이 다음 편집을 덮지 않는다.
  | { readonly step: 'saving' }
  | { readonly step: 'mailbox' }
  | { readonly step: 'sharing'; readonly photo: SharePhoto };

export type OwnerEvent =
  | {
      readonly type: 'chooseMain';
      readonly kind: MainKind;
      readonly look: MainPiece['look'];
    }
  | {
      readonly type: 'setMainLook';
      readonly key: string;
      readonly value: LookValue;
    }
  | { readonly type: 'createRequested' }
  | { readonly type: 'createFailed' }
  | { readonly type: 'created' }
  | { readonly type: 'startEdit' }
  | { readonly type: 'select'; readonly selection: SceneSelection | null }
  | { readonly type: 'changed' }
  | { readonly type: 'finishEdit' }
  | { readonly type: 'saved' }
  | { readonly type: 'saveFailed' }
  | { readonly type: 'openMailbox' }
  | { readonly type: 'openShare' }
  | { readonly type: 'sharePhotoReady'; readonly shot: Shot }
  | { readonly type: 'sharePhotoFailed' }
  | { readonly type: 'close' };

export const creatingState = (main: MainPiece): OwnerState => ({
  step: 'creating',
  main,
  saving: false,
});

export const ownerReducer = (
  state: OwnerState,
  event: OwnerEvent,
): OwnerState => {
  switch (event.type) {
    case 'chooseMain':
      return state.step === 'creating' && !state.saving
        ? { ...state, main: { kind: event.kind, look: event.look, yaw: 0 } }
        : state;
    case 'setMainLook':
      return state.step === 'creating' && !state.saving
        ? {
            ...state,
            main: {
              ...state.main,
              look: { ...state.main.look, [event.key]: event.value },
            },
          }
        : state;
    case 'createRequested':
      return state.step === 'creating' ? { ...state, saving: true } : state;
    case 'createFailed':
      return state.step === 'creating' ? { ...state, saving: false } : state;
    case 'created':
      return state.step === 'creating' ? { step: 'viewing' } : state;
    case 'startEdit':
      return state.step === 'viewing'
        ? { step: 'editing', selection: null, dirty: false }
        : state;
    case 'select':
      return state.step === 'editing'
        ? { ...state, selection: event.selection }
        : state;
    case 'changed':
      return state.step === 'editing' ? { ...state, dirty: true } : state;
    case 'finishEdit':
      if (state.step !== 'editing') return state;
      return state.dirty ? { step: 'saving' } : { step: 'viewing' };
    case 'saved':
    case 'saveFailed':
      return state.step === 'saving' ? { step: 'viewing' } : state;
    case 'openMailbox':
      return state.step === 'viewing' ? { step: 'mailbox' } : state;
    case 'openShare':
      return state.step === 'viewing'
        ? { step: 'sharing', photo: { status: 'making' } }
        : state;
    // 창을 닫은 뒤 늦게 끝난 사진은 버린다.
    case 'sharePhotoReady':
      return state.step === 'sharing' && state.photo.status === 'making'
        ? { step: 'sharing', photo: { status: 'ready', shot: event.shot } }
        : state;
    case 'sharePhotoFailed':
      return state.step === 'sharing' && state.photo.status === 'making'
        ? { step: 'sharing', photo: { status: 'failed' } }
        : state;
    case 'close':
      return state.step === 'mailbox' || state.step === 'sharing'
        ? { step: 'viewing' }
        : state;
  }
};
