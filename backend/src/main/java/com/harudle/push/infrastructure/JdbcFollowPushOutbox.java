package com.harudle.push.infrastructure;

import com.harudle.push.service.port.FollowPushOutbox;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class JdbcFollowPushOutbox implements FollowPushOutbox {

    private static final Duration REFOLLOW_COOLDOWN = Duration.ofMinutes(10);
    private static final String BY_DIRECTION = """
            o.event_type = 'FOLLOW_CREATED'
              AND o.follow_actor_user_id = :actorUserId AND o.recipient_user_id = :recipientUserId
            """;
    private static final String ENQUEUE = """
            INSERT INTO notification_outbox
                (id, event_id, event_type, follow_actor_user_id, recipient_user_id, push_registration_id,
                 available_at, deadline_base_at)
            SELECT gen_random_uuid(), :eventId, 'FOLLOW_CREATED', :actorUserId, r.user_id, r.id,
                   :occurredAt, :occurredAt
            FROM push_registrations r
            """ + ValidPushRegistrationSql.JOINS + """
            WHERE r.user_id = :recipientUserId AND
            """ + ValidPushRegistrationSql.CONDITION + """
              AND NOT EXISTS (SELECT 1 FROM notification_outbox o WHERE
            """ + BY_DIRECTION + """
                  AND o.attempt_count > 0 AND o.updated_at > :cooldownBoundary)
            ON CONFLICT (event_id, push_registration_id) DO NOTHING
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final UnsentJobUpdate unsentJobs;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final boolean fcmEnabled;
    private final boolean followPushEnabled;

    JdbcFollowPushOutbox(JdbcTemplate jdbc, ApplicationEventPublisher events, @Qualifier("serviceClock") Clock clock,
            @Value("${harudle.push.fcm.enabled:false}") boolean fcmEnabled,
            @Value("${harudle.push.follow.enabled:false}") boolean followPushEnabled) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.unsentJobs = new UnsentJobUpdate(jdbc);
        this.events = events;
        this.clock = clock;
        this.fcmEnabled = fcmEnabled;
        this.followPushEnabled = followPushEnabled;
    }

    @Override
    public int enqueueFollow(UUID eventId, UUID actorUserId, UUID recipientUserId, Instant occurredAt) {
        if (!fcmEnabled || !followPushEnabled) {
            return 0;
        }
        int created = jdbc.update(ENQUEUE, Map.of("eventId", eventId, "actorUserId", actorUserId,
                "recipientUserId", recipientUserId, "occurredAt", Timestamp.from(occurredAt),
                "cooldownBoundary", Timestamp.from(occurredAt.minus(REFOLLOW_COOLDOWN))));
        if (created > 0) {
            events.publishEvent(new JpaFeedPushOutbox.JobsQueued());
        }
        return created;
    }

    @Override
    public int cancelUnsentDirection(UUID actorUserId, UUID recipientUserId) {
        return unsentJobs.apply(null, BY_DIRECTION + " AND " + UnsentJobUpdate.UNSENT, UnsentJobUpdate.CANCEL,
                Map.of("actorUserId", actorUserId, "recipientUserId", recipientUserId), clock.instant());
    }
}
