package com.harudle.push.infrastructure;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * 여러 미발송 작업을 한 번에 바꾸는 경로의 공통 잠금 순서다.
 * 좋아요 묶음(4단계)을 id 순으로 먼저 잠그고, 작업(5단계)을 id 순으로 잠가 바꾼 뒤,
 * 남은 미발송 작업이 없는 OPEN 묶음을 SKIPPED로 닫는다. 호출자의 트랜잭션에서만 실행한다.
 * 작업 조건과 묶음 조건은 작업 별칭 {@code o}, 묶음 별칭 {@code g}를 쓰는 SQL 조각이다.
 * 상태가 없으므로 사용하는 저장소마다 같은 JdbcTemplate으로 만든다.
 */
final class UnsentJobUpdate {

    static final String CANCEL = """
            status = 'CANCELLED', lock_token = NULL, locked_until = NULL,
            sent_at = NULL, updated_at = :updatedAt
            """;
    static final String EXPIRE = """
            status = 'FAILED', lock_token = NULL, locked_until = NULL,
            last_error_code = 'RETRY_DEADLINE', updated_at = :updatedAt
            """;
    static final String UNSENT = "o.status IN ('PENDING', 'PROCESSING')";
    private static final String LOCK_DIGESTS = """
            SELECT g.id FROM like_push_digests g
            WHERE g.status = 'OPEN' AND %s
            ORDER BY g.id
            FOR NO KEY UPDATE
            """;
    private static final String DIGESTS_OF_JOBS = """
            g.id IN (SELECT o.event_id FROM notification_outbox o
                     WHERE o.event_type = 'LIKE_DIGEST' AND %s)
            """;
    private static final String UPDATE_JOBS = """
            WITH targets AS MATERIALIZED (
                SELECT o.id FROM notification_outbox o
                WHERE %s
                ORDER BY o.id
                FOR NO KEY UPDATE OF o
            )
            UPDATE notification_outbox o SET %s
            FROM targets WHERE o.id = targets.id
            """;
    private static final String CLOSE_EMPTY_DIGESTS = """
            UPDATE like_push_digests g SET status = 'SKIPPED', closed_at = :closedAt
            WHERE g.id IN (:digestIds) AND g.status = 'OPEN'
              AND NOT EXISTS (SELECT 1 FROM notification_outbox o
                  WHERE o.event_id = g.id AND o.event_type = 'LIKE_DIGEST'
                    AND o.status IN ('PENDING', 'PROCESSING'))
            """;

    private final NamedParameterJdbcTemplate jdbc;

    UnsentJobUpdate(JdbcTemplate jdbc) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    /** 바꿀 작업이 속한 OPEN 묶음만 잠그고 닫는다. */
    int apply(String jobCondition, String set, Map<String, ?> parameters, Instant now) {
        return apply(DIGESTS_OF_JOBS.formatted(jobCondition), jobCondition, set, parameters, now);
    }

    /** digestCondition이 null이면 묶음을 잠그지 않는다(LIKE_DIGEST를 바꾸지 않는 경로). */
    int apply(String digestCondition, String jobCondition, String set, Map<String, ?> parameters, Instant now) {
        Map<String, Object> values = new HashMap<>(parameters);
        values.put("updatedAt", Timestamp.from(now));
        values.put("closedAt", Timestamp.from(now));
        List<UUID> digests = digestCondition == null ? List.of()
                : jdbc.queryForList(LOCK_DIGESTS.formatted(digestCondition), values, UUID.class);
        int changed = jdbc.update(UPDATE_JOBS.formatted(jobCondition, set), values);
        if (!digests.isEmpty()) {
            values.put("digestIds", digests);
            jdbc.update(CLOSE_EMPTY_DIGESTS, values);
        }
        return changed;
    }
}
