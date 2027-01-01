package com.harudle.push.infrastructure;

import com.harudle.push.service.port.DailyTopicPushOutbox;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class JdbcDailyTopicPushOutbox implements DailyTopicPushOutbox {

    private static final String ENQUEUE = """
            INSERT INTO notification_outbox
                (id, event_id, event_type, recipient_user_id, push_registration_id, available_at, deadline_base_at)
            SELECT gen_random_uuid(), :topicId, 'DAILY_TOPIC', r.user_id, r.id, :occurredAt, :deadlineBaseAt
            FROM push_registrations r
            """ + ValidPushRegistrationSql.JOINS + """
            WHERE
            """ + ValidPushRegistrationSql.CONDITION + """
              AND NOT EXISTS (
                  SELECT 1 FROM moderation_states m
                  WHERE m.target_type = 'USER' AND m.target_id = r.user_id AND m.restricted
              )
            ON CONFLICT (event_id, push_registration_id) DO NOTHING
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    JdbcDailyTopicPushOutbox(JdbcTemplate jdbc, ApplicationEventPublisher events) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.events = events;
    }

    @Override
    public int enqueueDailyTopic(UUID topicId, Instant occurredAt, Instant expiresAt) {
        // 큐는 기준 시각에 공통 기한을 더해 만료를 판단하므로, 더한 결과가 expiresAt이 되도록 기준을 당긴다.
        Instant deadlineBaseAt = expiresAt.minus(JdbcPushDeliveryQueue.DEADLINE);
        int created = jdbc.update(ENQUEUE, Map.of("topicId", topicId, "occurredAt", Timestamp.from(occurredAt),
                "deadlineBaseAt", Timestamp.from(deadlineBaseAt)));
        if (created > 0) {
            events.publishEvent(new JpaFeedPushOutbox.JobsQueued());
        }
        return created;
    }
}
