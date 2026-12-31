package com.harudle.push.infrastructure;

import com.harudle.common.persistence.DeadlockRetryingTransactions;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Isolation;

/**
 * 좋아요 묶음의 작업을 처음 점유했을 때 개수와 닉네임 대상을 고정하고 묶음을 닫는다.
 * 점유 커밋 뒤의 새 트랜잭션에서 묶음(4) → 작업(5) 순서로 잠근다. 같은 묶음의 다른 기기 작업과 재시도는
 * 다시 세지 않고 고정값을 쓴다.
 */
@Component
class LikeDigestFixation {

    private static final String LOCK_DIGEST = """
            SELECT recipient_user_id, feed_id, window_started_at, status
            FROM like_push_digests WHERE id = ? FOR NO KEY UPDATE
            """;
    private static final String LOCK_OWN_JOB = """
            SELECT id FROM notification_outbox
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            FOR NO KEY UPDATE
            """;
    // 묶음 잠금을 얻은 뒤의 별도 문장이라 READ COMMITTED의 새 스냅숏으로 흡수된 좋아요를 모두 본다.
    // 취소된 좋아요(행 없음), 탈퇴 회원, 수신자와 차단 관계인 회원, 수신자 본인의 좋아요를 뺀다.
    // 계정 정지 회원의 좋아요는 센다.
    private static final String COUNT_LIKES = """
            SELECT count(*) AS like_count,
                   (array_agg(l.user_id ORDER BY l.created_at DESC, l.id DESC))[1] AS latest_actor_user_id
            FROM feed_likes l
            JOIN users liker ON liker.id = l.user_id AND liker.deleted_at IS NULL
            WHERE l.feed_id = ? AND l.created_at >= ? AND l.user_id <> ?
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = ? AND b.blocked_id = l.user_id)
                     OR (b.blocker_id = l.user_id AND b.blocked_id = ?)
              )
            """;
    private static final String SEND_DIGEST = """
            UPDATE like_push_digests SET status = 'SENT', like_count = ?, latest_actor_user_id = ?, closed_at = ?
            WHERE id = ? AND status = 'OPEN'
            """;
    private static final String SKIP_DIGEST = """
            UPDATE like_push_digests SET status = 'SKIPPED', closed_at = ?
            WHERE id = ? AND status = 'OPEN'
            """;
    private static final String CANCEL_OWN_JOB = """
            UPDATE notification_outbox SET status = 'CANCELLED', lock_token = NULL, locked_until = NULL,
                updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String DIGEST_JOBS = "o.event_id = :digestId AND o.event_type = 'LIKE_DIGEST' AND "
            + UnsentJobUpdate.UNSENT;

    private final JdbcTemplate jdbc;
    private final UnsentJobUpdate unsentJobs;
    private final DeadlockRetryingTransactions transactions;

    LikeDigestFixation(JdbcTemplate jdbc, DeadlockRetryingTransactions transactions) {
        this.jdbc = jdbc;
        this.unsentJobs = new UnsentJobUpdate(jdbc);
        this.transactions = transactions;
    }

    DigestPreparation prepare(JdbcPushDeliveryQueue.Claim claim, Instant now) {
        return transactions.execute(Isolation.READ_COMMITTED, () -> prepareLocked(claim, now));
    }

    private DigestPreparation prepareLocked(JdbcPushDeliveryQueue.Claim claim, Instant now) {
        List<Digest> digests = jdbc.query(LOCK_DIGEST, (rs, row) -> new Digest(
                rs.getObject("recipient_user_id", UUID.class), rs.getObject("feed_id", UUID.class),
                rs.getObject("window_started_at", OffsetDateTime.class).toInstant(),
                rs.getString("status")), claim.eventId());
        if (jdbc.queryForList(LOCK_OWN_JOB, UUID.class, claim.id(), claim.lockToken()).isEmpty()) {
            return DigestPreparation.LOST;
        }
        if (digests.isEmpty()) {
            // 수신자 탈퇴 연쇄 삭제처럼 묶음이 없으면 보낼 내용도 없다.
            cancelOwnJob(claim, now);
            return DigestPreparation.SKIPPED;
        }
        Digest digest = digests.getFirst();
        return switch (digest.status()) {
            case "SENT" -> DigestPreparation.READY;
            case "SKIPPED" -> {
                cancelOwnJob(claim, now);
                yield DigestPreparation.SKIPPED;
            }
            default -> fix(claim, digest, now);
        };
    }

    private DigestPreparation fix(JdbcPushDeliveryQueue.Claim claim, Digest digest, Instant now) {
        Count count = jdbc.queryForObject(COUNT_LIKES, (rs, row) -> new Count(rs.getInt("like_count"),
                        rs.getObject("latest_actor_user_id", UUID.class)),
                digest.feedId(), Timestamp.from(digest.windowStartedAt()), digest.recipientId(),
                digest.recipientId(), digest.recipientId());
        if (count != null && count.likeCount() > 0) {
            jdbc.update(SEND_DIGEST, count.likeCount(), count.latestActorUserId(), Timestamp.from(now),
                    claim.eventId());
            return DigestPreparation.READY;
        }
        jdbc.update(SKIP_DIGEST, Timestamp.from(now), claim.eventId());
        // 묶음은 이미 잠갔으므로 남은 작업(자기 작업 포함)만 id 순으로 잠가 취소한다.
        unsentJobs.apply(null, DIGEST_JOBS, UnsentJobUpdate.CANCEL, Map.of("digestId", claim.eventId()), now);
        return DigestPreparation.SKIPPED;
    }

    private void cancelOwnJob(JdbcPushDeliveryQueue.Claim claim, Instant now) {
        jdbc.update(CANCEL_OWN_JOB, Timestamp.from(now), claim.id(), claim.lockToken());
    }

    /** LOST는 자기 작업이 이미 다른 경로로 바뀐 경우다. */
    enum DigestPreparation { READY, SKIPPED, LOST }

    private record Digest(UUID recipientId, UUID feedId, Instant windowStartedAt, String status) { }

    private record Count(int likeCount, UUID latestActorUserId) { }
}
