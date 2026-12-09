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
});
