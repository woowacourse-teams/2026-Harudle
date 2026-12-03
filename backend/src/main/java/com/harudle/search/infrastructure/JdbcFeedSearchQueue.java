package com.harudle.search.infrastructure;

import com.harudle.search.service.FeedSearchIndexer.Action;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

// 메서드마다 문장 하나로 끝나서, 외부 AI를 부르는 동안 DB 트랜잭션을 잡고 있지 않는다.
public class JdbcFeedSearchQueue {

    private static final String CLAIM = """
            WITH candidate AS (
                SELECT o.id FROM feed_search_outbox o
                WHERE (o.status = 'PENDING' AND o.available_at <= ?)
                   OR (o.status = 'PROCESSING' AND o.locked_until <= ?)
                ORDER BY o.available_at, o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
            )
            UPDATE feed_search_outbox o
            SET status = 'PROCESSING', lock_token = ?, locked_until = ?,
                attempt_count = o.attempt_count + 1, updated_at = ?
            FROM candidate WHERE o.id = candidate.id
            RETURNING o.id, o.feed_id, o.action, o.lock_token, o.attempt_count
            """;
    private static final String DONE = """
            UPDATE feed_search_outbox SET status = 'DONE', lock_token = NULL, locked_until = NULL,
                last_error_code = NULL, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String RETRY = """
            UPDATE feed_search_outbox SET status = 'PENDING', lock_token = NULL, locked_until = NULL,
                available_at = ?, last_error_code = ?, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;
    private static final String FAIL = """
            UPDATE feed_search_outbox SET status = 'FAILED', lock_token = NULL, locked_until = NULL,
                last_error_code = ?, updated_at = ?
            WHERE id = ? AND status = 'PROCESSING' AND lock_token = ?
            """;

    private final JdbcTemplate jdbc;
    private final Duration lockTimeout;

    public JdbcFeedSearchQueue(JdbcTemplate jdbc, Duration lockTimeout) {
        this.jdbc = jdbc;
        this.lockTimeout = lockTimeout;
    }

    public Optional<Job> claim(Instant now) {
        UUID token = UUID.randomUUID();

        return jdbc.query(CLAIM, (rs, row) -> new Job(
                        rs.getObject("id", UUID.class), rs.getObject("feed_id", UUID.class),
                        Action.valueOf(rs.getString("action")), rs.getObject("lock_token", UUID.class),
                        rs.getInt("attempt_count")),
                time(now), time(now), token, time(now.plus(lockTimeout)), time(now)).stream().findFirst();
    }

    public boolean done(Job job, Instant now) {
        return jdbc.update(DONE, time(now), job.id(), job.lockToken()) == 1;
    }

    public boolean retry(Job job, Instant availableAt, String errorCode, Instant now) {
        return jdbc.update(RETRY, time(availableAt), errorCode, time(now), job.id(), job.lockToken()) == 1;
    }

    public boolean fail(Job job, String errorCode, Instant now) {
        return jdbc.update(FAIL, errorCode, time(now), job.id(), job.lockToken()) == 1;
    }

    private static Timestamp time(Instant instant) {
        return Timestamp.from(instant);
    }

    public record Job(UUID id, UUID feedId, Action action, UUID lockToken, int attemptCount) {
    }
}
