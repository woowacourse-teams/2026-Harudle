package com.harudle.push.service.port;

import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * 댓글과 좋아요 푸시를 반응 저장과 같은 트랜잭션에서 예약하거나 취소한다. 입력값과 각 필드는 null을 허용하지 않는다.
 * 실제 FCM 전송은 커밋 후 워커가 한다. 예약 저장이 실패하면 반응 저장도 취소된다.
 */
public interface ReactionPushOutbox {

    /**
     * 수신자별 유효 기기마다 COMMENT_CREATED 작업을 댓글 시각으로 예약하고 예약한 작업 수를 반환한다.
     * 호출자는 피드 잠금 뒤 {@link FeedPushPublicationGuard#lockForPublication(Set)}으로 댓글 작성자와
     * 피드 작성자의 공유 잠금을 먼저 얻고 수신자를 계산한다. 간격 제한 없이 댓글마다 예약한다.
     * FCM이 꺼져 있으면 예약하지 않고 0을 반환한다.
     */
    int enqueueComment(CommentCreated event);

    /**
     * 새 좋아요를 (피드 작성자, 피드)의 10분 묶음에 넣는다. 살아 있는 OPEN 묶음이 있으면 흡수하고,
     * 없으면 새 묶음과 기기별 LIKE_DIGEST 작업을 예약한다. FCM이 꺼져 있으면 아무것도 만들지 않는다.
     */
    LikeDigestScheduleResult scheduleLikeDigest(LikeDigestRequest request);

    /** 댓글 삭제 트랜잭션에서 그 댓글의 미발송 COMMENT_CREATED 작업을 취소하고 취소한 수를 반환한다. */
    int cancelUnsentByComment(UUID commentId);

    record CommentCreated(UUID commentId, UUID feedId, UUID actorUserId, Set<UUID> recipientUserIds,
                          Instant occurredAt) {
        public CommentCreated {
            Objects.requireNonNull(commentId, "commentId는 필수입니다.");
            Objects.requireNonNull(feedId, "feedId는 필수입니다.");
            Objects.requireNonNull(actorUserId, "actorUserId는 필수입니다.");
            recipientUserIds = Set.copyOf(Objects.requireNonNull(recipientUserIds, "recipientUserIds는 필수입니다."));
            Objects.requireNonNull(occurredAt, "occurredAt은 필수입니다.");
        }
    }

    record LikeDigestRequest(UUID feedId, UUID recipientUserId, Instant likedAt) {
        public LikeDigestRequest {
            Objects.requireNonNull(feedId, "feedId는 필수입니다.");
            Objects.requireNonNull(recipientUserId, "recipientUserId는 필수입니다.");
            Objects.requireNonNull(likedAt, "likedAt은 필수입니다.");
        }
    }

    /** CREATED: 새 묶음 예약, ABSORBED: 살아 있는 묶음에 흡수, NO_DEVICE: 유효 기기 없음, PUSH_DISABLED: FCM 꺼짐. */
    enum LikeDigestScheduleResult { CREATED, ABSORBED, NO_DEVICE, PUSH_DISABLED }
}
