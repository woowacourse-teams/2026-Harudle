package com.harudle.push.infrastructure;

import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * FCM에 보낼 제목, 본문, 목적지와 data다. data에는 이벤트 종류, ID와 대상별 필드가 들어 있다.
 */
record PushMessage(String title, String body, UUID eventId, Destination destination, Map<String, String> data) {
    PushMessage {
        Objects.requireNonNull(title);
        Objects.requireNonNull(body);
        Objects.requireNonNull(eventId);
        Objects.requireNonNull(destination);
        data = Map.copyOf(data);
    }

    sealed interface Destination permits FeedDestination, ProfileDestination, DiaryWriteDestination { }

    record FeedDestination(UUID feedId) implements Destination {
        FeedDestination {
            Objects.requireNonNull(feedId);
        }
    }

    record ProfileDestination(UUID userId, Instant expiresAt) implements Destination {
        ProfileDestination {
            Objects.requireNonNull(userId);
            Objects.requireNonNull(expiresAt);
        }
    }

    record DiaryWriteDestination(Instant expiresAt) implements Destination {
        DiaryWriteDestination {
            Objects.requireNonNull(expiresAt);
        }
    }
}
