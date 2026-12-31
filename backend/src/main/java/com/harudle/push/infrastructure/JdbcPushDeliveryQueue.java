package com.harudle.push.infrastructure;

import com.harudle.common.persistence.DeadlockRetryingTransactions;
import com.harudle.push.service.port.PushJobCancellation;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기기별 푸시 작업의 점유와 결과 기록이다. 재시도 기한과 점유 조건은 이벤트 종류와 관계없이
 * notification_outbox.deadline_base_at 하나를 기준으로 한다.
 */
@Repository
class JdbcPushDeliveryQueue {

    private static final Duration LEASE = Duration.ofMinutes(5);
    static final Duration DEADLINE = Duration.ofHours(24);
    private static final String CLAIM = """
            WITH candidate AS (
                SELECT o.id FROM notification_outbox o
                WHERE ((o.status = 'PENDING' AND o.available_at <= ?)
                    OR (o.status = 'PROCESSING' AND o.locked_until <= ?))
                  AND o.deadline_base_at > ?
                ORDER BY o.available_at, o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
            )
            UPDATE notification_outbox o
            SET status = 'PROCESSING', lock_token = ?, locked_until = ?,
                attempt_count = o.attempt_count + 1, updated_at = ?
            FROM candidate WHERE o.id = candidate.id
            RETURNING o.id, o.event_type, o.event_id, o.feed_id, o.push_registration_id,
                o.lock_token, o.locked_until, o.attempt_count, o.deadline_base_at
            """;
    private static final String TARGET = """
            SELECT r.recipient_value, r.version, o.event_type,
                   (d.user_id = o.recipient_user_id) AS recipient_is_feed_author,
                   c.author_id AS comment_author_id,
                   g.like_count, g.latest_actor_user_id,
                   (g.latest_actor_user_id IS NOT NULL
                    AND EXISTS (SELECT 1 FROM users liker
                        WHERE liker.id = g.latest_actor_user_id AND liker.deleted_at IS NULL)
                    AND NOT EXISTS (SELECT 1 FROM user_blocks lb
                        WHERE (lb.blocker_id = g.latest_actor_user_id AND lb.blocked_id = o.recipient_user_id)
                           OR (lb.blocker_id = o.recipient_user_id AND lb.blocked_id = g.latest_actor_user_id))
                   ) AS nickname_usable
            FROM notification_outbox o
            JOIN push_registrations r ON r.id = o.push_registration_id
                AND r.user_id = o.recipient_user_id AND r.revoked_at IS NULL
            JOIN auth_sessions s ON s.id = r.session_id AND s.user_id = r.user_id
                AND s.revoked_at IS NULL
            JOIN users u ON u.id = r.user_id AND u.deleted_at IS NULL
            JOIN feeds f ON f.id = o.feed_id AND f.deleted_at IS NULL
            JOIN diaries d ON d.id = f.diary_id AND d.deleted_at IS NULL
            JOIN users author ON author.id = d.user_id AND author.deleted_at IS NULL
            LEFT JOIN comments c ON o.event_type = 'COMMENT_CREATED' AND c.id = o.event_id
            LEFT JOIN like_push_digests g ON o.event_type = 'LIKE_DIGEST' AND g.id = o.event_id
            WHERE o.id = ? AND o.status = 'PROCESSING' AND o.lock_token = ?
              AND o.locked_until > ?
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = r.user_id AND b.blocked_id = d.user_id)
                     OR (b.blocker_id = d.user_id AND b.blocked_id = r.user_id)
              )
              AND NOT EXISTS (SELECT 1 FROM feeds hidden_feed
                  JOIN moderation_states moderation ON moderation.target_type = 'FEED'
                    AND moderation.target_id = hidden_feed.id AND moderation.restricted
                  WHERE hidden_feed.diary_id = f.diary_id)
              AND EXISTS (SELECT 1 FROM refresh_tokens rt
                  WHERE rt.session_id = s.id AND rt.user_id = s.user_id
                    AND rt.revoked_at IS NULL AND rt.expires_at > ?)
              AND (o.event_type = 'FEED_PUBLISHED'
                OR (o.event_type = 'COMMENT_CREATED' AND c.id IS NOT NULL AND c.deleted_at IS NULL
                    AND EXISTS (SELECT 1 FROM users commenter
                        WHERE commenter.id = c.author_id AND commenter.deleted_at IS NULL)
                    AND NOT EXISTS (SELECT 1 FROM moderation_states comment_moderation
                        WHERE comment_moderation.target_type = 'COMMENT'
                          AND comment_moderation.target_id = c.id AND comment_moderation.restricted)
                    AND NOT EXISTS (SELECT 1 FROM user_blocks cb
                        WHERE (cb.blocker_id = c.author_id AND cb.blocked_id = r.user_id)
                           OR (cb.blocker_id = r.user_id AND cb.blocked_id = c.author_id)))
                OR (o.event_type = 'LIKE_DIGEST' AND g.status = 'SENT'))
            """;
    private static final String FOLLOW_TARGET = """
            SELECT r.recipient_value, r.version, actor.id AS actor_id, actor.nickname, o.recipient_user_id
            FROM notification_outbox o
            JOIN push_registrations r ON r.id = o.push_registration_id AND r.user_id = o.recipient_user_id
            """ + ValidPushRegistrationSql.JOINS + """
            JOIN user_follows relation ON relation.follower_id = o.follow_actor_user_id
                AND relation.following_id = o.recipient_user_id AND relation.event_id = o.event_id
            JOIN users actor ON actor.id = relation.follower_id AND actor.deleted_at IS NULL
            WHERE o.id = ? AND o.event_type = 'FOLLOW_CREATED' AND o.status = 'PROCESSING'
              AND o.lock_token = ? AND o.locked_until > ?
              AND actor.nickname IS NOT NULL AND actor.profile_image_code IS NOT NULL
              AND push_user.nickname IS NOT NULL AND push_user.profile_image_code IS NOT NULL
              AND EXISTS (SELECT 1 FROM oauth_accounts a WHERE a.user_id = actor.id)
              AND EXISTS (SELECT 1 FROM oauth_accounts a WHERE a.user_id = push_user.id)
              AND NOT EXISTS (
                  SELECT 1 FROM moderation_states m
                  WHERE m.target_type = 'USER' AND m.target_id = actor.id AND m.restricted
              )
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = actor.id AND b.blocked_id = push_user.id)
                     OR (b.blocker_id = push_user.id AND b.blocked_id = actor.id)
              )
              AND
            """ + ValidPushRegistrationSql.CONDITION_AT_PARAMETER;
    private static final String DAILY_TOPIC_TARGET = """
            SELECT r.recipient_value, r.version, topic.topic_date, topic.message
            FROM notification_outbox o
            JOIN push_registrations r ON r.id = o.push_registration_id AND r.user_id = o.recipient_user_id
            """ + ValidPushRegistrationSql.JOINS + """
            JOIN daily_topics topic ON topic.id = o.event_id
            WHERE o.id = ? AND o.event_type = 'DAILY_TOPIC' AND o.status = 'PROCESSING'
              AND o.lock_token = ? AND o.locked_until > ?
              AND NOT EXISTS (
                  SELECT 1 FROM moderation_states m
                  WHERE m.target_type = 'USER' AND m.target_id = push_user.id AND m.restricted
              )
              AND
            """ + ValidPushRegistrationSql.CONDITION_AT_PARAMETER;
    private static final String EXPIRING = """
            o.deadline_base_at <= :deadline
              AND (o.status = 'PENDING' OR (o.status = 'PROCESSING' AND o.locked_until <= :now))
            """;
    private static final String CLAIMED = "o.id = :id AND o.lock_token = :token AND o.status = 'PROCESSING'";
    private static final String SENT = """
            UPDATE notification_outbox SET status = 'SENT', sent_at = ?, lock_token = NULL,
                locked_until = NULL, last_error_code = NULL, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String RETRY = """
            UPDATE notification_outbox SET status = 'PENDING', available_at = ?,
                lock_token = NULL, locked_until = NULL, last_error_code = ?, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String STOP = """
            UPDATE notification_outbox SET status = ?, lock_token = NULL,
                locked_until = NULL, last_error_code = ?, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String REVOKE_UNREGISTERED = """
            UPDATE push_registrations SET revoked_at = ?, updated_at = ?
            WHERE id = ? AND recipient_value = ? AND version = ? AND revoked_at IS NULL
            """;

    private final JdbcTemplate jdbc;
    private final UnsentJobUpdate unsentJobs;
    private final PushJobCancellation cancellation;
    private final DeadlockRetryingTransactions transactions;

    JdbcPushDeliveryQueue(JdbcTemplate jdbc, PushJobCancellation cancellation,
                          DeadlockRetryingTransactions transactions) {
        this.jdbc = jdbc;
        this.unsentJobs = new UnsentJobUpdate(jdbc);
        this.cancellation = cancellation;
        this.transactions = transactions;
    }

    /** 작업 행(5단계)만 잡는 단독 트랜잭션으로 커밋한다. */
    @Transactional
    public Optional<Claim> claim(Instant now) {
        UUID token = UUID.randomUUID();
        return jdbc.query(CLAIM, (rs, row) -> new Claim(
                        rs.getObject("id", UUID.class), rs.getObject("event_id", UUID.class),
                        rs.getObject("feed_id", UUID.class), rs.getObject("push_registration_id", UUID.class),
                        rs.getObject("lock_token", UUID.class),
                        rs.getObject("locked_until", OffsetDateTime.class).toInstant(), rs.getInt("attempt_count"),
                        rs.getObject("deadline_base_at", OffsetDateTime.class).toInstant(),
                        PushEventType.valueOf(rs.getString("event_type"))),
                time(now), time(now), time(now.minus(DEADLINE)), token,
                time(now.plus(LEASE)), time(now)).stream().findFirst();
    }

    /** 만료될 LIKE_DIGEST 작업의 OPEN 묶음(4) → 작업(5) 순서로 잠가 만료하고, 빈 묶음을 닫는다. */
    public int expire(Instant now) {
        return transactions.execute(Isolation.READ_COMMITTED, () -> unsentJobs.apply(EXPIRING,
                UnsentJobUpdate.EXPIRE, Map.of("deadline", time(now.minus(DEADLINE)), "now", time(now)), now));
    }

    /**
     * 점유한 작업 하나를 재시도 기한 초과로 끝낸다. 주기 만료와 같은 경로라서 LIKE_DIGEST면
     * OPEN 묶음(4) → 작업(5) 순서로 잠그고, 미발송 작업이 남지 않은 묶음을 닫는다.
     */
    public boolean expireClaimed(Claim claim, Instant now) {
        return transactions.execute(Isolation.READ_COMMITTED, () -> unsentJobs.apply(CLAIMED,
                UnsentJobUpdate.EXPIRE, Map.of("id", claim.id(), "token", claim.lockToken()), now)) == 1;
    }

    @Transactional(readOnly = true)
    public Optional<Target> target(Claim claim, Instant now) {
        if (claim.eventType() == PushEventType.FOLLOW_CREATED) {
            return jdbc.query(FOLLOW_TARGET, (rs, row) -> followTarget(rs, claim.expiresAt()),
                    claim.id(), claim.lockToken(), time(now), time(now)).stream().findFirst();
        }
        if (claim.eventType() == PushEventType.DAILY_TOPIC) {
            return jdbc.query(DAILY_TOPIC_TARGET, (rs, row) -> dailyTopicTarget(rs, claim.expiresAt()),
                    claim.id(), claim.lockToken(), time(now), time(now)).stream().findFirst();
        }
        return jdbc.query(TARGET, (rs, row) -> feedTarget(rs),
                claim.id(), claim.lockToken(), time(now), time(now)).stream().findFirst();
    }

    @Transactional
    public boolean sent(Claim claim, Instant now) {
        return jdbc.update(SENT, time(now), time(now), claim.id(), claim.lockToken()) == 1;
    }

    @Transactional
    public boolean retry(Claim claim, Instant availableAt, String errorCode, Instant now) {
        return jdbc.update(RETRY, time(availableAt), errorCode, time(now),
                claim.id(), claim.lockToken()) == 1;
    }

    @Transactional
    public boolean fail(Claim claim, String errorCode, Instant now) {
        return stop(claim, "FAILED", errorCode, now);
    }

    @Transactional
    public boolean cancel(Claim claim, Instant now) {
        return stop(claim, "CANCELLED", null, now);
    }

    /** 기기 등록 행(3) → 묶음(4) → 작업(5) 순서다. */
    @Transactional
    public boolean revokeUnregistered(Claim claim, Target target, Instant now) {
        int revoked = jdbc.update(REVOKE_UNREGISTERED, time(now), time(now),
                claim.registrationId(), target.fid(), target.version());
        if (revoked == 0) {
            return false;
        }
        cancellation.cancelByRegistration(claim.registrationId(), now);
        return true;
    }

    private boolean stop(Claim claim, String status, String errorCode, Instant now) {
        return jdbc.update(STOP, status, errorCode, time(now), claim.id(), claim.lockToken()) == 1;
    }

    private static Target feedTarget(ResultSet rs) throws SQLException {
        String fid = rs.getString("recipient_value");
        long version = rs.getLong("version");
        Content content = switch (PushEventType.valueOf(rs.getString("event_type"))) {
            case FEED_PUBLISHED -> new FeedPublishedContent();
            case COMMENT_CREATED -> new CommentContent(rs.getObject("comment_author_id", UUID.class),
                    rs.getBoolean("recipient_is_feed_author"));
            case LIKE_DIGEST -> new LikeDigestContent(rs.getInt("like_count"),
                    rs.getObject("latest_actor_user_id", UUID.class), rs.getBoolean("nickname_usable"));
            case FOLLOW_CREATED -> throw new IllegalStateException("팔로우 푸시는 회원 대상으로 조회해야 합니다.");
            case DAILY_TOPIC -> throw new IllegalStateException("추천 주제 푸시는 주제 대상으로 조회해야 합니다.");
        };
        return new Target(fid, version, content);
    }

    private static Target followTarget(ResultSet rs, Instant expiresAt) throws SQLException {
        FollowContent content = new FollowContent(rs.getObject("actor_id", UUID.class),
                rs.getObject("recipient_user_id", UUID.class), rs.getString("nickname"), expiresAt);
        return new Target(rs.getString("recipient_value"), rs.getLong("version"), content);
    }

    private static Target dailyTopicTarget(ResultSet rs, Instant expiresAt) throws SQLException {
        DailyTopicContent content = new DailyTopicContent(rs.getObject("topic_date", LocalDate.class),
                rs.getString("message"), expiresAt);
        return new Target(rs.getString("recipient_value"), rs.getLong("version"), content);
    }

    private static Timestamp time(Instant instant) {
        return Timestamp.from(instant);
    }

    /**
     * 재시도 기한의 기준은 게시, 댓글, 팔로우 생성 시각 또는 좋아요 묶음 발송 예정 시각이다.
     * 추천 주제는 발송 종료 시각에 만료되도록 당겨 저장한 시각이다.
     */
    record Claim(UUID id, UUID eventId, @Nullable UUID feedId, UUID registrationId, UUID lockToken, Instant lockedUntil,
                 int attemptCount, Instant deadlineBaseAt, PushEventType eventType) {
        Instant expiresAt() {
            return deadlineBaseAt.plus(DEADLINE);
        }
    }

    /** 발송 직전에 다시 읽은 기기 FID와 이벤트별 메시지 재료다. */
    record Target(String fid, long version, Content content) { }

    sealed interface Content permits FeedPublishedContent, CommentContent, LikeDigestContent, FollowContent,
            DailyTopicContent { }

    record FeedPublishedContent() implements Content { }

    record CommentContent(UUID actorUserId, boolean recipientIsFeedAuthor) implements Content { }

    /** nicknameUsable이 false면 닉네임 없이 보낸다. 고정된 개수는 그대로 쓴다. */
    record LikeDigestContent(int likeCount, @Nullable UUID latestActorUserId, boolean nicknameUsable)
            implements Content { }

    record FollowContent(UUID actorUserId, UUID recipientUserId, String actorNickname, Instant expiresAt)
            implements Content { }

    record DailyTopicContent(LocalDate date, String message, Instant expiresAt) implements Content { }
}
