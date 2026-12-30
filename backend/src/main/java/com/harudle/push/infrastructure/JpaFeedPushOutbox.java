package com.harudle.push.infrastructure;

import com.harudle.push.service.port.FeedPushOutbox;
import com.harudle.push.service.port.FeedPushPublicationGuard;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JpaFeedPushOutbox implements FeedPushOutbox {
    private static final String AUTHOR = """
            SELECT d.user_id FROM feeds f JOIN diaries d ON d.id = f.diary_id
            WHERE f.id = :feedId AND f.deleted_at IS NULL
            """;
    private static final String ENQUEUE = """
            INSERT INTO notification_outbox
                (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id,
                 available_at, deadline_base_at)
            SELECT gen_random_uuid(), :eventId, 'FEED_PUBLISHED', f.id, r.user_id, r.id, :publishedAt, :publishedAt
            FROM feeds f
            JOIN diaries d ON d.id = f.diary_id
            JOIN push_registrations r ON r.user_id <> d.user_id
            """ + ValidPushRegistrationSql.JOINS + """
            WHERE f.id = :feedId AND f.deleted_at IS NULL AND
            """ + ValidPushRegistrationSql.CONDITION + """
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = r.user_id AND b.blocked_id = d.user_id)
                     OR (b.blocker_id = d.user_id AND b.blocked_id = r.user_id)
              )
              AND NOT EXISTS (SELECT 1 FROM feeds hidden_feed
                  JOIN moderation_states moderation ON moderation.target_type = 'FEED'
                    AND moderation.target_id = hidden_feed.id AND moderation.restricted
                  WHERE hidden_feed.diary_id = f.diary_id)
            ON CONFLICT (event_id, push_registration_id) DO NOTHING
            """;

    private static final String BY_FEED = "o.feed_id = :feedId AND " + UnsentJobUpdate.UNSENT;
    // 피드 삭제는 그 피드의 OPEN 묶음을 모두 닫으므로 작업이 남지 않은 OPEN 묶음도 함께 잠근다.
    private static final String FEED_DIGESTS = "g.feed_id = :feedId";

    // 피드 작성자, 댓글 작성자, 팔로우 요청자와 수신자 사이의 미발송 작업이다.
    // LIKE_DIGEST의 수신자는 피드 작성자 본인이라 첫 조건에 걸리지 않으므로 묶음을 잠그지 않는다.
    private static final String BETWEEN_USERS = UnsentJobUpdate.UNSENT + """
             AND (
                EXISTS (SELECT 1 FROM feeds f JOIN diaries d ON d.id = f.diary_id
                    WHERE f.id = o.feed_id
                      AND ((o.recipient_user_id = :first AND d.user_id = :second)
                        OR (o.recipient_user_id = :second AND d.user_id = :first)))
                OR (o.event_type = 'COMMENT_CREATED' AND EXISTS (SELECT 1 FROM comments c
                    WHERE c.id = o.event_id
                      AND ((c.author_id = :first AND o.recipient_user_id = :second)
                        OR (c.author_id = :second AND o.recipient_user_id = :first))))
                OR (o.event_type = 'FOLLOW_CREATED'
                    AND ((o.follow_actor_user_id = :first AND o.recipient_user_id = :second)
                        OR (o.follow_actor_user_id = :second AND o.recipient_user_id = :first)))
              )
            """;

    private final EntityManager entityManager;
    private final ApplicationEventPublisher events;
    private final FeedPushPublicationGuard publicationGuard;
    private final UnsentJobUpdate unsentJobs;
    private final Clock clock;

    JpaFeedPushOutbox(EntityManager entityManager, ApplicationEventPublisher events,
            FeedPushPublicationGuard publicationGuard, JdbcTemplate jdbc, @Qualifier("serviceClock") Clock clock) {
        this.entityManager = entityManager;
        this.events = events;
        this.publicationGuard = publicationGuard;
        this.unsentJobs = new UnsentJobUpdate(jdbc);
        this.clock = clock;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public int enqueuePublished(FeedPublished event) {
        Objects.requireNonNull(event, "event는 필수입니다.");
        Objects.requireNonNull(event.eventId(), "eventId는 필수입니다.");
        Objects.requireNonNull(event.feedId(), "feedId는 필수입니다.");
        Objects.requireNonNull(event.publishedAt(), "publishedAt은 필수입니다.");
        var authors = entityManager.createNativeQuery(AUTHOR, UUID.class)
                .setParameter("feedId", event.feedId()).getResultList();
        if (authors.isEmpty()) {
            return 0;
        }
        publicationGuard.lockForPublication((UUID) authors.getFirst());
        // 잠금을 기다리는 동안 차단이 커밋될 수 있으므로 반드시 별도 RC 문장에서 다시 검사한다.
        int created = entityManager.createNativeQuery(ENQUEUE)
                .setParameter("eventId", event.eventId())
                .setParameter("feedId", event.feedId())
                .setParameter("publishedAt", event.publishedAt())
                .executeUpdate();
        if (created > 0) {
            events.publishEvent(new JobsQueued());
        }
        return created;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public int cancelUnsentByFeed(UUID feedId) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        // 피드 잠금(1) 뒤 묶음(4) → 작업(5) 순서로 잠그고, 세 종류의 미발송 작업을 모두 취소한다.
        return unsentJobs.apply(FEED_DIGESTS, BY_FEED, UnsentJobUpdate.CANCEL, Map.of("feedId", feedId),
                clock.instant());
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public int cancelUnsentBetweenUsers(UUID firstUserId, UUID secondUserId) {
        Objects.requireNonNull(firstUserId, "첫 번째 회원 ID는 필수입니다.");
        Objects.requireNonNull(secondUserId, "두 번째 회원 ID는 필수입니다.");
        return unsentJobs.apply(null, BETWEEN_USERS, UnsentJobUpdate.CANCEL,
                Map.of("first", firstUserId, "second", secondUserId), clock.instant());
    }

    record JobsQueued() { }
}
