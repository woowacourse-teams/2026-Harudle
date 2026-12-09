import { describe, expect, it } from '@jest/globals';
import type { PieceChoice } from '../api/types';
import {
  friendReducer,
  INITIAL_FRIEND_STATE,
  type FriendEvent,
  type FriendState,
} from './friendFlow';

const draft = { senderName: '유나', story: '첫눈 오던 날 같이 만든 눈사람' };
const choice: PieceChoice = { kind: 'snowman', look: {}, size: 'LARGE' };
const placement = { x: -8, z: -1.5, yaw: 0.3 };
const comic = { generationId: 'g-1', title: '첫눈', imageUrl: '/comic.jpg' };

const run = (...events: FriendEvent[]): FriendState =>
  events.reduce(friendReducer, INITIAL_FRIEND_STATE);

const writeAndSubmit = (loggedIn: boolean): FriendEvent[] => [
  { type: 'write', draft: { senderName: '', story: '' } },
  { type: 'submit', draft, loggedIn, idempotencyKey: 'key-1', at: 1 },
];

describe('친구 편지 흐름', () => {
  it('로그인하지 않은 친구는 쓴 글을 지닌 채 가입 단계로 간다', () => {
    expect(run(...writeAndSubmit(false))).toEqual({ step: 'joining', draft });
  });

  it('가입 창에서 돌아가면 쓴 글이 편지지에 그대로 남는다', () => {
    expect(run(...writeAndSubmit(false), { type: 'backToWriting' })).toEqual({
      step: 'writing',
      draft,
      error: null,
    });
  });

  it('만화가 먼저 끝나도 조각을 놓아야 보낸다', () => {
    const state = run(
      ...writeAndSubmit(true),
      { type: 'generationAccepted', generationId: 'g-1' },
      { type: 'generationSucceeded', comic },
      { type: 'choosePiece', choice },
    );
    expect(state.step).toBe('making');
    expect(
      run(
        ...writeAndSubmit(true),
        { type: 'generationAccepted', generationId: 'g-1' },
        { type: 'generationSucceeded', comic },
        { type: 'choosePiece', choice },
        { type: 'place', placement },
      ),
    ).toEqual({
      step: 'sending',
      draft,
      startedAt: 1,
      comic,
      choice,
      placement,
    });
  });

  it('조각을 먼저 놓으면 만화가 완성되는 순간 보낸다', () => {
    const state = run(
      ...writeAndSubmit(true),
      { type: 'choosePiece', choice },
      { type: 'place', placement },
      { type: 'generationAccepted', generationId: 'g-1' },
      { type: 'generationSucceeded', comic },
    );
    expect(state).toEqual({
      step: 'sending',
      draft,
      startedAt: 1,
      comic,
      choice,
      placement,
    });
  });

  it('조각을 고르지 않고는 놓을 수 없다', () => {
    const state = run(...writeAndSubmit(true), { type: 'place', placement });
    expect(state).toMatchObject({
      step: 'making',
      piece: { status: 'choosing', choice: null },
    });
  });

  const placed: FriendEvent[] = [
    ...writeAndSubmit(true),
    { type: 'generationAccepted', generationId: 'g-1' },
    { type: 'generationSucceeded', comic },
    { type: 'choosePiece', choice },
    { type: 'place', placement },
  ];

  it('보내기에 실패하면 완성된 만화를 지닌 채 조각을 다시 놓게 한다', () => {
    const state = run(...placed, {
      type: 'sendFailed',
      message: '실패',
      final: false,
    });
    expect(state).toEqual({
      step: 'making',
      draft,
      startedAt: 1,
      comic: { status: 'ready', ...comic },
      piece: { status: 'choosing', choice },
      error: '실패',
      confirmingCancel: false,
    });
  });

  it('다시 보내도 받아 주지 않는 오류면 편지 쓰기를 끝내고 닫으면 구경으로 돌아간다', () => {
    const stopped = run(...placed, {
      type: 'sendFailed',
      message: '편지를 받는 기간이 끝났어요.',
      final: true,
    });
    expect(stopped).toEqual({
      step: 'stopped',
      message: '편지를 받는 기간이 끝났어요.',
    });
    expect(friendReducer(stopped, { type: 'place', placement })).toBe(stopped);
    expect(friendReducer(stopped, { type: 'closeNotice' })).toEqual({
      step: 'browsing',
    });
  });

  it('만화 생성에 실패하면 쓴 글과 함께 편지지로 돌아간다', () => {
    expect(
      run(...writeAndSubmit(true), {
        type: 'generationFailed',
        message: '못 그렸어요',
      }),
    ).toEqual({ step: 'writing', draft, error: '못 그렸어요' });
  });

  it('보낸 뒤에는 보낸 만화를 보여 주고 닫으면 구경으로 돌아간다', () => {
    const sent = run(
      ...writeAndSubmit(true),
      { type: 'generationAccepted', generationId: 'g-1' },
      { type: 'generationSucceeded', comic },
      { type: 'choosePiece', choice },
      { type: 'place', placement },
      { type: 'sendSucceeded' },
    );
    expect(sent).toEqual({ step: 'sent', senderName: '유나', comic });
    expect(friendReducer(sent, { type: 'closeSent' })).toEqual({
      step: 'browsing',
    });
  });

  it('가입하고 돌아오면 저장한 글로 바로 만화를 그리기 시작한다', () => {
    expect(
      run({ type: 'resume', draft, idempotencyKey: 'key-2', at: 1 }),
    ).toMatchObject({
      step: 'making',
      draft,
      startedAt: 1,
      comic: { status: 'requesting', idempotencyKey: 'key-2' },
    });
  });

  it('로그인한 친구에게 약관 동의가 필요하면 쓴 글을 지닌 채 가입 창으로 가고, 동의하면 다시 그린다', () => {
    const joining = run(...writeAndSubmit(true), { type: 'termsRequired' });
    expect(joining).toEqual({ step: 'joining', draft });
    expect(
      friendReducer(joining, {
        type: 'resume',
        draft,
        idempotencyKey: 'key-3',
        at: 2,
      }),
    ).toMatchObject({
      step: 'making',
      draft,
      comic: { status: 'requesting', idempotencyKey: 'key-3' },
    });
  });

  it('오늘 횟수를 다 쓴 채 로그인하고 돌아오면 쓴 글을 지닌 채 안내한다', () => {
    const limited = run({ type: 'limitReached', draft });
    expect(limited).toEqual({ step: 'limited', draft });
    expect(friendReducer(limited, { type: 'closeNotice' })).toEqual({
      step: 'browsing',
    });
  });

  it('만화를 요청하다 횟수가 모자라면 쓴 글을 지닌 채 안내한다', () => {
    expect(
      run(...writeAndSubmit(true), { type: 'limitReached', draft: null }),
    ).toEqual({ step: 'limited', draft });
  });

  it('그리는 중에는 오늘 횟수가 빠진다고 알린 뒤에만 그만둔다', () => {
    const making = run(...writeAndSubmit(true));
    expect(friendReducer(making, { type: 'cancel' })).toBe(making);
    const asking = friendReducer(making, { type: 'askCancel' });
    expect(asking).toMatchObject({ step: 'making', confirmingCancel: true });
    expect(friendReducer(asking, { type: 'keepMaking' })).toEqual(making);
    expect(friendReducer(asking, { type: 'cancel' })).toEqual({
      step: 'browsing',
    });
  });
});
