import type { LookValue, MainKind, MainPiece } from '../api/types';
import type { SceneSelection } from '../scene/engine/village';

export interface Shot {
  readonly blob: Blob;
  readonly url: string;
}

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
  | { readonly step: 'sharing'; readonly shot: Shot };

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
  | { readonly type: 'openShare'; readonly shot: Shot }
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
        ? { step: 'sharing', shot: event.shot }
        : state;
    case 'close':
      return state.step === 'mailbox' || state.step === 'sharing'
        ? { step: 'viewing' }
        : state;
  }
};
