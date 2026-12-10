import { describe, expect, it } from '@jest/globals';
import type { PieceChoice } from '../api/types';
import {
  friendReducer,
  INITIAL_FRIEND_STATE,
  type FriendEvent,
  type FriendState,
} from './friendFlow';

const text = { senderName: '유나', story: '첫눈 오던 날 같이 만든 눈사람' };
const draft = { ...text, idempotencyKey: 'key-1' };
// 서버가 만화 요청을 받은 뒤에는 키를 다시 쓰지 않는다.
const accepted = { ...text, idempotencyKey: null };
const choice: PieceChoice = { kind: 'snowman', look: {}, size: 'LARGE' };
const placement = { x: -8, z: -1.5, yaw: 0.3 };
const comic = { generationId: 'g-1', title: '첫눈', imageUrl: '/comic.jpg' };

const run = (...events: FriendEvent[]): FriendState =>
  events.reduce(friendReducer, INITIAL_FRIEND_STATE);

// 동의 완료는 가입 창이 들고 있던 바로 그 글에만 이어진다.
const agreeTo = (state: FriendState, at: number): FriendEvent => {
  if (state.step !== 'joining') throw new Error('가입 창이 아니에요.');
  return {
    type: 'termsAccepted',
    draft: state.draft,
    idempotencyKey: 'key-3',
    at,
  };
};

const writeAndSubmit = (loggedIn: boolean): FriendEvent[] => [
  { type: 'write', draft: { senderName: '', story: '', idempotencyKey: null } },
  { type: 'submit', text, loggedIn, idempotencyKey: 'key-1', at: 1 },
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
      draft: accepted,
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
      draft: accepted,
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
      draft: accepted,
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
      run({ type: 'resume', draft: accepted, idempotencyKey: 'key-2', at: 1 }),
    ).toMatchObject({
      step: 'making',
      draft: { ...text, idempotencyKey: 'key-2' },
      startedAt: 1,
      comic: { status: 'requesting' },
    });
  });

  it('로그인한 친구에게 약관 동의가 필요하면 쓴 글을 지닌 채 가입 창으로 가고, 동의하면 다시 그린다', () => {
    const joining = run(...writeAndSubmit(true), { type: 'termsRequired' });
    expect(joining).toEqual({ step: 'joining', draft });
    expect(friendReducer(joining, agreeTo(joining, 2))).toMatchObject({
      step: 'making',
      draft,
      comic: { status: 'requesting' },
    });
  });

  it('동의를 기다리는 사이 편지지를 닫았으면 늦게 끝난 동의로 그리지 않는다', () => {
    const joining = run(...writeAndSubmit(true), { type: 'termsRequired' });
    const agreed = agreeTo(joining, 2);
    const closed = run(
      ...writeAndSubmit(true),
      { type: 'termsRequired' },
      { type: 'backToWriting' },
      { type: 'closeSheet' },
    );
    expect(friendReducer(closed, agreed)).toEqual({ step: 'browsing' });

    // 글을 고쳐 다시 가입 창에 왔으면 앞선 동의는 새 글을 그리지 않는다.
    const rejoined = friendReducer(
      friendReducer(friendReducer(joining, { type: 'backToWriting' }), {
        type: 'submit',
        text,
        loggedIn: true,
        idempotencyKey: 'key-4',
        at: 3,
      }),
      { type: 'termsRequired' },
    );
    expect(friendReducer(rejoined, agreed)).toBe(rejoined);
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

  it('만화 요청의 응답을 받지 못하고 같은 이야기로 다시 그리면 처음 키를 다시 보낸다', () => {
    expect(
      run(
        ...writeAndSubmit(true),
        { type: 'generationFailed', message: '연결이 끊겼어요' },
        {
          type: 'submit',
          text,
          loggedIn: true,
          idempotencyKey: 'key-2',
          at: 2,
        },
      ),
    ).toMatchObject({
      step: 'making',
      draft,
      comic: { status: 'requesting' },
    });
  });

  it('이야기를 고쳐 다시 그리면 새 만화이므로 새 키를 쓴다', () => {
    const story = '둘째 날 같이 만든 눈오리';
    expect(
      run(
        ...writeAndSubmit(true),
        { type: 'generationFailed', message: '연결이 끊겼어요' },
        {
          type: 'submit',
          text: { ...text, story },
          loggedIn: true,
          idempotencyKey: 'key-2',
          at: 2,
        },
      ),
    ).toMatchObject({ draft: { story, idempotencyKey: 'key-2' } });
  });

  it('서버가 만화 요청을 받은 뒤 그리기에 실패하면 다시 그릴 때 새 키를 쓴다', () => {
    expect(
      run(
        ...writeAndSubmit(true),
        { type: 'generationAccepted', generationId: 'g-1' },
        { type: 'generationFailed', message: '못 그렸어요' },
        {
          type: 'submit',
          text,
          loggedIn: true,
          idempotencyKey: 'key-2',
          at: 2,
        },
      ),
    ).toMatchObject({ draft: { idempotencyKey: 'key-2' } });
  });
});
