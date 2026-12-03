package com.harudle.push.infrastructure;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * FCM에 보낼 제목, 본문과 data다. data에는 항상 type, eventId, feedId가 있고 LIKE_DIGEST만 likeCount를 더한다.
 * 댓글 내용, 일기 원문, 이메일은 넣지 않는다.
 */
record PushMessage(String title, String body, UUID eventId, UUID feedId, Map<String, String> data) {
    PushMessage {
        Objects.requireNonNull(title);
        Objects.requireNonNull(body);
        Objects.requireNonNull(eventId);
        Objects.requireNonNull(feedId);
        data = Map.copyOf(data);
    }
}
