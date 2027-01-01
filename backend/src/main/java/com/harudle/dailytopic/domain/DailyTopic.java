package com.harudle.dailytopic.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 날짜마다 하나뿐인 추천 주제다. dispatchedAt이 있으면 그날의 푸시 작업을 이미 만들었다. */
public record DailyTopic(UUID id, LocalDate date, String topic, String message, @Nullable Instant dispatchedAt) {

    public boolean hasSameContent(String otherTopic, String otherMessage) {
        return topic.equals(otherTopic) && message.equals(otherMessage);
    }

    public boolean isDispatched() {
        return dispatchedAt != null;
    }
}
