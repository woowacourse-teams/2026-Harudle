package com.harudle.push.service.port;

import java.time.Instant;
import java.util.UUID;

/** 같은 회원 쌍 잠금과 트랜잭션 안에서 새 팔로우의 기기별 작업을 예약하거나 취소한다. */
public interface FollowPushOutbox {

    int enqueueFollow(UUID eventId, UUID actorUserId, UUID recipientUserId, Instant occurredAt);

    int cancelUnsentDirection(UUID actorUserId, UUID recipientUserId);
}
