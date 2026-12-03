package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.support.ServiceIntegrationTestSupport;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class FinishedPushCleanupPersistenceTest extends ServiceIntegrationTestSupport {

    // 다른 테스트가 남긴 행보다 충분히 과거여서 기준 시각에 걸리지 않는다.
    private static final Instant OLD = Instant.parse("2020-01-01T00:00:00Z");
    private static final Instant CUTOFF = OLD.plus(Duration.ofDays(1));
    private static final Instant RECENT = OLD.plus(Duration.ofDays(2));

    @Autowired private JdbcTemplate jdbc;
    @Autowired private FinishedPushCleanup cleanup;

    private final List<UUID> users = new ArrayList<>();
    private UUID author;
    private UUID recipient;
    private UUID registration;
    private UUID feed;

    @BeforeEach
    void setUp() {
        author = member();
        recipient = member();
        registration = device(recipient);
        feed = feed(author);
    }

    @AfterEach
    void tearDown() {
        for (UUID user : users) {
            jdbc.update("DELETE FROM users WHERE id = ?", user);
        }
    }

    @Test
    @DisplayName("기준 시각 이전에 끝난 작업만 지우고 최근에 끝난 작업과 보내지 않은 작업은 남긴다")
    void deletesOnlyOldFinishedJobs() {
        UUID oldSent = job("SENT", OLD);
        UUID oldCancelled = job("CANCELLED", OLD);
        UUID oldFailed = job("FAILED", CUTOFF);
        UUID recentSent = job("SENT", RECENT);
        UUID oldPending = job("PENDING", OLD);
        UUID oldProcessing = job("PROCESSING", OLD);

        FinishedPushCleanup.Result result = cleanup.deleteFinishedBefore(CUTOFF);

        assertThat(result.deletedJobs()).isGreaterThanOrEqualTo(3);
        assertThat(existingJobs(oldSent, oldCancelled, oldFailed, recentSent, oldPending, oldProcessing))
                .containsExactlyInAnyOrder(recentSent, oldPending, oldProcessing);
    }

    @Test
    @DisplayName("닫힌 지 오래된 좋아요 묶음 중 보내지 않은 작업이 없는 것만 지운다")
    void deletesOnlyOldClosedDigestsWithoutUnsentJobs() {
        UUID oldSent = digest("SENT", OLD);
        UUID oldSkipped = digest("SKIPPED", OLD);
        UUID sentWithPendingJob = digest("SENT", OLD);
        digestJob(sentWithPendingJob, "PENDING");
        UUID sentWithFinishedJob = digest("SENT", OLD);
        digestJob(sentWithFinishedJob, "SENT");
        UUID recentSent = digest("SENT", RECENT);
        UUID open = digest("OPEN", null);

        cleanup.deleteFinishedBefore(CUTOFF);

        assertThat(existingDigests(oldSent, oldSkipped, sentWithPendingJob, sentWithFinishedJob, recentSent, open))
                .containsExactlyInAnyOrder(sentWithPendingJob, recentSent, open);
    }

    @Test
    @DisplayName("한 배치 크기를 넘는 끝난 작업도 여러 번 나눠 모두 지운다")
    void deletesFinishedJobsAcrossBatches() {
        int total = FinishedPushCleanup.BATCH_SIZE + 1;
        jdbc.update("""
                INSERT INTO notification_outbox
                    (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id,
                     status, available_at, deadline_base_at, updated_at, sent_at)
                SELECT gen_random_uuid(), gen_random_uuid(), 'FEED_PUBLISHED', ?, ?, ?,
                       'SENT', ?, ?, ?, ?
                FROM generate_series(1, ?)
                """, feed, recipient, registration, time(OLD), time(OLD), time(OLD), time(OLD), total);

        FinishedPushCleanup.Result result = cleanup.deleteFinishedBefore(CUTOFF);

        assertThat(result.deletedJobs()).isGreaterThanOrEqualTo(total);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notification_outbox WHERE feed_id = ?",
                Integer.class, feed)).isZero();
    }

    private UUID job(String status, Instant updatedAt) {
        UUID id = UUID.randomUUID();
        insertJob(id, UUID.randomUUID(), "FEED_PUBLISHED", status, updatedAt);
        return id;
    }

    private void digestJob(UUID digest, String status) {
        insertJob(UUID.randomUUID(), digest, "LIKE_DIGEST", status, OLD);
    }

    private void insertJob(UUID id, UUID eventId, String eventType, String status, Instant updatedAt) {
        boolean processing = status.equals("PROCESSING");
        jdbc.update("""
                INSERT INTO notification_outbox
                    (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id,
                     status, available_at, deadline_base_at, updated_at, sent_at, lock_token, locked_until,
                     attempt_count)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, eventId, eventType, feed, recipient, registration, status, time(updatedAt),
                time(updatedAt), time(updatedAt), status.equals("SENT") ? time(updatedAt) : null,
                processing ? UUID.randomUUID() : null, processing ? time(updatedAt.plusSeconds(300)) : null,
                processing ? 1 : 0);
    }

    private UUID digest(String status, Instant closedAt) {
        UUID id = UUID.randomUUID();
        Instant start = closedAt == null ? RECENT : closedAt.minusSeconds(600);
        jdbc.update("""
                INSERT INTO like_push_digests
                    (id, recipient_user_id, feed_id, window_started_at, scheduled_at, status, like_count, closed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, id, recipient, feed, time(start), time(start.plusSeconds(600)), status,
                status.equals("SENT") ? 1 : null, closedAt == null ? null : time(closedAt));
        return id;
    }

    private List<UUID> existingJobs(UUID... ids) {
        return existing("notification_outbox", ids);
    }

    private List<UUID> existingDigests(UUID... ids) {
        return existing("like_push_digests", ids);
    }

    private List<UUID> existing(String table, UUID... ids) {
        return jdbc.queryForList("SELECT id FROM " + table + " WHERE id = ANY (?)", UUID.class,
                (Object) ids);
    }

    private UUID member() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name, nickname, profile_image_code) VALUES (?, ?, ?, 1)",
                id, "푸시정리", "정리" + id.toString().substring(0, 8));
        users.add(id);
        return id;
    }

    private UUID device(UUID user) {
        UUID session = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, user);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, ?, ?)
                """, id, user, UUID.randomUUID(), "FID-" + id, session);
        return id;
    }

    private UUID feed(UUID user) {
        UUID diary = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, user);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id, published_at) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'), ?)", id, diary, time(OLD));
        return id;
    }

    private static Timestamp time(Instant instant) {
        return Timestamp.from(instant);
    }
}
