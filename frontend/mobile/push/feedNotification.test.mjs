import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeedNotificationHandoff } from './feedNotification.ts';

const first = {
  type: 'FEED_PUBLISHED',
  eventId: '00000000-0000-4000-8000-000000000001',
  feedId: '00000000-0000-4000-8000-00000000000a',
};
const second = {
  ...first,
  eventId: '00000000-0000-4000-8000-000000000002',
};
const ready = { type: 'push.feedReady' };
const handled = (eventId) => ({ type: 'push.feedHandled', eventId });

const device = (send) => {
  const handoff = createFeedNotificationHandoff();
  return {
    open: (data) => handoff.open(data, send),
    receive: (message) => handoff.receive(message, send),
  };
};

test('웹이 준비되기 전 받은 클릭을 재전달하고 처리 확인 뒤 지운다', () => {
  const sent = [];
  let readyToReceive = false;
  const handoff = device((notification) => {
    if (readyToReceive) sent.push(notification);
  });

  assert.equal(handoff.open(first), true);
  assert.deepEqual(sent, []);

  readyToReceive = true;
  handoff.receive(ready);
  handoff.receive(handled(first.eventId));
  handoff.receive(ready);

  assert.deepEqual(sent, [{ eventId: first.eventId, feedId: first.feedId }]);
});

test('같은 이벤트의 중복 탭은 무시하고 같은 피드의 다른 이벤트는 각각 전달한다', () => {
  const sent = [];
  const handoff = device(({ eventId }) => {
    sent.push(eventId);
  });

  assert.equal(handoff.open(first), true);
  assert.equal(handoff.open(first), false);
  handoff.receive(handled(first.eventId));
  assert.equal(handoff.open(first), false);
  assert.equal(handoff.open(second), true);

  assert.deepEqual(sent, [first.eventId, second.eventId]);
});

test('이전 이벤트의 처리 확인은 최신 대기 클릭을 지우지 않는다', () => {
  const sent = [];
  const handoff = device(({ eventId }) => {
    sent.push(eventId);
  });

  handoff.open(first);
  handoff.open(second);
  handoff.receive(handled(first.eventId));
  handoff.receive(ready);
  handoff.receive(handled(second.eventId));
  handoff.receive(ready);

  assert.deepEqual(sent, [first.eventId, second.eventId, second.eventId]);
});

test('다른 종류와 유효하지 않은 피드 또는 이벤트 ID를 무시한다', () => {
  const handoff = device(() => {
    assert.fail('유효하지 않은 알림을 전달하면 안 된다');
  });

  for (const data of [
    null,
    { ...first, type: 'FOLLOW_CREATED' },
    { ...first, type: 'COMMENT_CREATED' },
    { ...first, type: 'LIKE_DIGEST' },
    { ...first, eventId: undefined },
    { ...first, eventId: 'arbitrary-event' },
    { ...first, feedId: undefined },
    { ...first, feedId: '/feeds/untrusted' },
  ]) {
    assert.equal(handoff.open(data), false);
  }
});
