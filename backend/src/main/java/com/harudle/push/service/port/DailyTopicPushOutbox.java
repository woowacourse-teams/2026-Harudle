package com.harudle.push.service.port;

import java.time.Instant;
import java.util.UUID;

/** 호출자의 트랜잭션 안에서 유효한 모든 기기에 추천 주제 작업을 하나씩 예약한다. */
public interface DailyTopicPushOutbox {

    int enqueueDailyTopic(UUID topicId, Instant occurredAt, Instant expiresAt);
}
