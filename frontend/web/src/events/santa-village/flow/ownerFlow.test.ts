import { describe, expect, it } from '@jest/globals';
import {
  creatingState,
  ownerReducer,
  type OwnerEvent,
  type OwnerState,
} from './ownerFlow';

const run = (...events: OwnerEvent[]): OwnerState =>
  events.reduce(
    ownerReducer,
    creatingState({ kind: 'tree', look: {}, yaw: 0 }),
  );

describe('마을 주인 흐름', () => {
  it('고른 곳과 꾸민 색을 담아 마을을 만든다', () => {
    expect(
      run(
        { type: 'chooseMain', kind: 'teddy', look: { main: '#a8703f' } },
        { type: 'setMainLook', key: 'hat', value: false },
      ),
    ).toEqual({
      step: 'creating',
      main: { kind: 'teddy', look: { main: '#a8703f', hat: false }, yaw: 0 },
      saving: false,
    });
  });

  it('만드는 요청 중에는 고른 것을 바꾸지 않는다', () => {
    const state = run(
      { type: 'createRequested' },
      { type: 'chooseMain', kind: 'santa', look: {} },
    );
    expect(state).toMatchObject({ main: { kind: 'tree' }, saving: true });
  });

  it('만든 뒤에는 편집, 편지함, 공유를 오간다', () => {
    const viewing = run({ type: 'createRequested' }, { type: 'created' });
    expect(viewing).toEqual({ step: 'viewing' });
    const editing = ownerReducer(viewing, { type: 'startEdit' });
    expect(ownerReducer(editing, { type: 'changed' })).toEqual({
      step: 'editing',
      selection: null,
      dirty: true,
    });
    expect(ownerReducer(editing, { type: 'openMailbox' })).toBe(editing);
    expect(
      ownerReducer(ownerReducer(viewing, { type: 'openMailbox' }), {
        type: 'close',
      }),
    ).toEqual({ step: 'viewing' });
  });

  it('바꾼 자리를 저장하는 동안에는 다시 편집하지 않고, 저장이 끝나야 다음 편집을 연다', () => {
    const viewing = run({ type: 'createRequested' }, { type: 'created' });
    const edits: OwnerEvent[] = [
      { type: 'startEdit' },
      { type: 'changed' },
      { type: 'finishEdit' },
    ];
    const saving = edits.reduce(ownerReducer, viewing);
    expect(saving).toEqual({ step: 'saving' });
    expect(ownerReducer(saving, { type: 'startEdit' })).toBe(saving);
    expect(ownerReducer(saving, { type: 'openMailbox' })).toBe(saving);
    expect(ownerReducer(saving, { type: 'saveFailed' })).toEqual({
      step: 'viewing',
    });
    expect(
      ownerReducer(ownerReducer(saving, { type: 'saved' }), {
        type: 'startEdit',
      }),
    ).toEqual({ step: 'editing', selection: null, dirty: false });
  });

  it('바꾼 것이 없으면 저장하지 않고 바로 편집을 마친다', () => {
    const viewing = run({ type: 'createRequested' }, { type: 'created' });
    const edits: OwnerEvent[] = [{ type: 'startEdit' }, { type: 'finishEdit' }];
    expect(edits.reduce(ownerReducer, viewing)).toEqual({ step: 'viewing' });
  });
});
