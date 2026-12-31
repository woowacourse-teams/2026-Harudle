package com.harudle.dailytopic.repository;

import com.harudle.dailytopic.domain.DailyTopic;
import com.harudle.dailytopic.domain.DailyTopicSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class DailyTopicRepository {

    private static final String INSERT_IF_ABSENT = """
            INSERT INTO daily_topics (id, topic_date, topic, message, source)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (topic_date) DO NOTHING
            """;
    private static final String FIND_FOR_UPDATE = """
            SELECT id, topic_date, topic, message, dispatched_at
            FROM daily_topics WHERE topic_date = ? FOR UPDATE
            """;
    private static final String MARK_DISPATCHED = "UPDATE daily_topics SET dispatched_at = ? WHERE id = ?";

    private final JdbcTemplate jdbc;

    public DailyTopicRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 같은 날짜를 저장 중인 다른 트랜잭션이 있으면 끝날 때까지 기다린 뒤 결과를 정한다. */
    public boolean insertIfAbsent(LocalDate date, String topic, String message, DailyTopicSource source) {
        return jdbc.update(INSERT_IF_ABSENT, UUID.randomUUID(), date, topic, message, source.name()) == 1;
    }

    public DailyTopic getForUpdate(LocalDate date) {
        return jdbc.queryForObject(FIND_FOR_UPDATE, DailyTopicRepository::map, date);
    }

    public void markDispatched(UUID id, Instant dispatchedAt) {
        jdbc.update(MARK_DISPATCHED, Timestamp.from(dispatchedAt), id);
    }

    private static DailyTopic map(ResultSet rs, int row) throws SQLException {
        OffsetDateTime dispatchedAt = rs.getObject("dispatched_at", OffsetDateTime.class);
        return new DailyTopic(rs.getObject("id", UUID.class), rs.getObject("topic_date", LocalDate.class),
                rs.getString("topic"), rs.getString("message"),
                dispatchedAt == null ? null : dispatchedAt.toInstant());
    }
}
