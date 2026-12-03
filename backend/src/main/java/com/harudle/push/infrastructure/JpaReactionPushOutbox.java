package com.harudle.push.infrastructure;

import com.harudle.push.service.ReactionPushProperties;
import com.harudle.push.service.port.ReactionPushOutbox;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 댓글과 좋아요 묶음 푸시를 notification_outbox에 예약한다. 모든 메서드는 반응 저장 트랜잭션 안에서만 실행한다.
 * 잠금은 피드(1) → 회원 쌍 가드(2) → 좋아요 묶음(4) → 작업(5) 순서로만 얻는다.
 * 피드(1)와 회원 쌍 가드(2)는 호출자가 먼저 얻는다. 이 저장소는 4, 5단계만 잠근다.
 */
@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class JpaReactionPushOutbox implements ReactionPushOutbox {

    private static final String ENQUEUE_COMMENT = """
            INSERT INTO notification_outbox
                (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id,
                 available_at, deadline_base_at)
            SELECT gen_random_uuid(), :commentId, 'COMMENT_CREATED', :feedId, r.user_id, r.id,
                   :occurredAt, :occurredAt
            FROM push_registrations r
            """ + ValidPushRegistrationSql.JOINS + """
            WHERE r.user_id = ANY(CAST(:recipients AS uuid[])) AND r.user_id <> :actorId AND
            """ + ValidPushRegistrationSql.CONDITION + """
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = r.user_id AND b.blocked_id = :actorId)
                     OR (b.blocker_id = :actorId AND b.blocked_id = r.user_id)
              )
            ON CONFLICT (event_id, push_registration_id) DO NOTHING
            """;
    private static final String LOCK_OPEN_DIGEST = """
            SELECT id FROM like_push_digests
            WHERE recipient_user_id = :recipientId AND feed_id = :feedId AND status = 'OPEN'
            FOR NO KEY UPDATE
            """;
    // 잠금을 얻은 뒤 별도 문장으로 읽어야 READ COMMITTED에서 고정 트랜잭션의 커밋 결과를 본다.
    // 재시도 기한이 지난 작업은 워커가 점유하지 않고 만료시키므로, 남아 있어도 살아 있는 묶음으로 보지 않는다.
    private static final String DIGEST_ALIVE = """
            SELECT count(*) FROM notification_outbox
            WHERE event_id = :digestId AND event_type = 'LIKE_DIGEST' AND status IN ('PENDING', 'PROCESSING')
              AND deadline_base_at > :deadline
            """;
    private static final String CLOSE_DEAD_DIGEST = """
            UPDATE like_push_digests SET status = 'SKIPPED', closed_at = :closedAt
            WHERE id = :digestId AND status = 'OPEN'
            """;
    private static final String CREATE_DIGEST = """
            WITH devices AS (
                SELECT r.id AS registration_id, r.user_id FROM push_registrations r
            """ + ValidPushRegistrationSql.JOINS + """
                WHERE r.user_id = :recipientId AND
            """ + ValidPushRegistrationSql.CONDITION + """
            ), digest AS (
                INSERT INTO like_push_digests (id, recipient_user_id, feed_id, window_started_at, scheduled_at)
                SELECT :digestId, :recipientId, :feedId, :likedAt, :scheduledAt
                WHERE EXISTS (SELECT 1 FROM devices)
                RETURNING id
            )
            INSERT INTO notification_outbox
                (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id,
                 available_at, deadline_base_at)
            SELECT gen_random_uuid(), digest.id, 'LIKE_DIGEST', :feedId, devices.user_id, devices.registration_id,
                   :scheduledAt, :scheduledAt
            FROM digest CROSS JOIN devices
            """;

    /** 워커와 같은 재시도 기한이다. */
    private static final Duration DEADLINE = Duration.ofHours(24);

    private final EntityManager entityManager;
    private final ApplicationEventPublisher events;
    private final UnsentJobUpdate unsentJobs;
    private final ReactionPushProperties properties;
    private final Clock clock;
    private final boolean pushEnabled;

    JpaReactionPushOutbox(EntityManager entityManager, ApplicationEventPublisher events, JdbcTemplate jdbc,
                          ReactionPushProperties properties, @Qualifier("serviceClock") Clock clock,
                          @Value("${harudle.push.fcm.enabled:false}") boolean pushEnabled) {
        this.entityManager = entityManager;
        this.events = events;
        this.unsentJobs = new UnsentJobUpdate(jdbc);
        this.properties = properties;
        this.clock = clock;
        this.pushEnabled = pushEnabled;
    }

    @Override
    public int enqueueComment(CommentCreated event) {
        Objects.requireNonNull(event, "event는 필수입니다.");
        if (!pushEnabled || event.recipientUserIds().isEmpty()) {
            // 워커가 없으면 작업이 만료되지 않고 쌓였다가 FCM을 켤 때 한꺼번에 나가므로 만들지 않는다.
            return 0;
        }
        // 호출자가 회원 쌍 가드(2)를 먼저 얻었으므로, 잠금 뒤의 별도 문장인 INSERT에서 차단을 다시 본다.
        int created = entityManager.createNativeQuery(ENQUEUE_COMMENT)
                .setParameter("commentId", event.commentId())
                .setParameter("feedId", event.feedId())
                .setParameter("actorId", event.actorUserId())
                // 참여자 수에 상한이 없으므로 배열 하나로 보내 바인드 값 수 제한을 피한다.
                .setParameter("recipients", event.recipientUserIds().toArray(UUID[]::new))
                .setParameter("occurredAt", event.occurredAt())
                .executeUpdate();
        if (created > 0) {
            events.publishEvent(new JpaFeedPushOutbox.JobsQueued());
        }
        return created;
    }

    @Override
    public LikeDigestScheduleResult scheduleLikeDigest(LikeDigestRequest request) {
        Objects.requireNonNull(request, "request는 필수입니다.");
        if (!pushEnabled) {
            // 워커가 없으면 묶음이 영원히 OPEN으로 남으므로 만들지 않는다.
            return LikeDigestScheduleResult.PUSH_DISABLED;
        }
        List<?> open = entityManager.createNativeQuery(LOCK_OPEN_DIGEST, UUID.class)
                .setParameter("recipientId", request.recipientUserId())
                .setParameter("feedId", request.feedId())
                .getResultList();
        if (!open.isEmpty()) {
            UUID digestId = (UUID) open.getFirst();
            // 잠금을 기다리는 동안 기한이 지났을 수 있으므로 잠금 뒤 현재 시각으로 확인한다.
            if (alive(digestId, clock.instant())) {
                return LikeDigestScheduleResult.ABSORBED;
            }
            // 기기 등록 삭제의 CASCADE처럼 서비스 코드를 거치지 않고 작업이 사라진 묶음을 닫는다.
            entityManager.createNativeQuery(CLOSE_DEAD_DIGEST)
                    .setParameter("digestId", digestId)
                    .setParameter("closedAt", request.likedAt())
                    .executeUpdate();
        }
        Instant scheduledAt = request.likedAt().plus(properties.likeDigest().window());
        int created = entityManager.createNativeQuery(CREATE_DIGEST)
                .setParameter("digestId", UUID.randomUUID())
                .setParameter("recipientId", request.recipientUserId())
                .setParameter("feedId", request.feedId())
                .setParameter("likedAt", request.likedAt())
                .setParameter("scheduledAt", scheduledAt)
                .executeUpdate();
        return created == 0 ? LikeDigestScheduleResult.NO_DEVICE : LikeDigestScheduleResult.CREATED;
    }

    @Override
    public int cancelUnsentByComment(UUID commentId) {
        Objects.requireNonNull(commentId, "commentId는 필수입니다.");
        // 댓글 작업은 묶음과 무관하므로 4단계를 건너뛰고 작업만 id 순으로 잠근다.
        return unsentJobs.apply(null,
                "o.event_id = :commentId AND o.event_type = 'COMMENT_CREATED' AND " + UnsentJobUpdate.UNSENT,
                UnsentJobUpdate.CANCEL, Map.of("commentId", commentId), clock.instant());
    }

    private boolean alive(UUID digestId, Instant now) {
        return ((Number) entityManager.createNativeQuery(DIGEST_ALIVE)
                .setParameter("digestId", digestId)
                .setParameter("deadline", now.minus(DEADLINE))
                .getSingleResult()).longValue() > 0;
    }
}
