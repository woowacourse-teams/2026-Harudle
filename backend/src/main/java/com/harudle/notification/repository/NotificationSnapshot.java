package com.harudle.notification.repository;

import com.harudle.notification.service.port.InAppNotificationRecorder.Type;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 탈퇴한 행위자의 ID는 노출하지 않는다. 알림 이력과 읽음 상태는 유지한다.
 * recipientIsFeedAuthor는 수신자가 알림 대상 피드의 작성자인지다. 댓글 참여자 알림의 문구를 나눌 때 쓴다.
 */
public record NotificationSnapshot(
        UUID id, UUID recipientId, @Nullable UUID actorId, UUID feedId,
        Type type, Instant createdAt, @Nullable Instant readAt, boolean recipientIsFeedAuthor
) {
}
