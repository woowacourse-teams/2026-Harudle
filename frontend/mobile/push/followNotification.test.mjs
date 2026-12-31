import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFollowNotificationHandoff } from './followNotification.ts';

const first = {
  type: 'FOLLOW_CREATED',
  eventId: '00000000-0000-4000-8000-000000000001',
  actorUserId: '00000000-0000-4000-8000-00000000000a',
  recipientUserId: '00000000-0000-4000-8000-00000000000b',
};
const second = {
  ...first,
  eventId: '00000000-0000-4000-8000-000000000002',
  actorUserId: '00000000-0000-4000-8000-00000000000c',
};
const ready = { type: 'push.followReady' };
const handled = (eventId) => ({ type: 'push.followHandled', eventId });

const device = (send) => {
  const handoff = createFollowNotificationHandoff();
  return {
    open: (data) => handoff.open(data, send),
    receive: (event) => handoff.receive(event, send),
  };
};

test('종료 상태에서 받은 알림은 수신기가 준비되면 다시 전달하고 확인 뒤 지운다', () => {
  const sent = [];
  let mounted = false;
  const handoff = device((notification) => {
    if (mounted) sent.push(notification);
  });

  assert.equal(handoff.open(first), true);
  assert.equal(handoff.open(first), false);
  assert.deepEqual(sent, []);
  mounted = true;
  handoff.receive(ready);
  handoff.receive(handled(first.eventId));
  handoff.receive(ready);
  assert.equal(handoff.open(first), false);
  assert.deepEqual(sent, [
    {
      eventId: first.eventId,
      actorUserId: first.actorUserId,
      recipientUserId: first.recipientUserId,
    },
  ]);
});

test('준비된 웹에서 여러 알림을 누르면 각각 전달하며 이전 응답은 최신 알림을 지우지 않는다', () => {
  const sent = [];
  const handoff = device(({ eventId }) => {
    sent.push(eventId);
  });

  handoff.receive(ready);
  handoff.open(first);
  handoff.open(second);
  handoff.receive(handled(first.eventId));
  handoff.receive(ready);
  handoff.receive(handled(second.eventId));
  handoff.receive(ready);

  assert.deepEqual(sent, [first.eventId, second.eventId, second.eventId]);
});

test('웹 수신기가 사라져도 확인되지 않은 새 클릭을 새 화면에 다시 전달한다', () => {
  const sent = [];
  let mounted = true;
  const handoff = device(({ eventId }) => {
    if (mounted) sent.push(eventId);
  });

  handoff.receive(ready);
  mounted = false;
  handoff.open(first);
  assert.deepEqual(sent, []);
  mounted = true;
  handoff.receive(ready);
  assert.deepEqual(sent, [first.eventId]);
});

test('같은 웹 문서의 주소가 바뀐 뒤에는 준비 신호를 다시 기다리지 않는다', () => {
  const sent = [];
  const handoff = device(({ eventId }) => sent.push(eventId));

  handoff.receive(ready);
  handoff.open(first);
  handoff.receive(handled(first.eventId));
  handoff.open(second);

  assert.deepEqual(sent, [first.eventId, second.eventId]);
});

test('기존 푸시, 잘못된 ID, 자기 자신을 가리키는 데이터는 프로필을 열지 않는다', () => {
  const handoff = device(() => {
    assert.fail('유효하지 않은 알림을 열면 안 된다');
  });

  handoff.receive(ready);
  for (const data of [
    undefined,
    { ...first, type: 'COMMENT_CREATED' },
    { ...first, eventId: 'invalid' },
    { ...first, actorUserId: 'https://invalid.example/profile' },
    { ...first, actorUserId: first.recipientUserId },
    { ...first, recipientUserId: undefined },
  ]) {
    assert.equal(handoff.open(data), false);
  }
});
