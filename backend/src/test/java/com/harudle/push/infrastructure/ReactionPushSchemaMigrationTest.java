package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** V49는 기존 미발송 작업의 기한을 유지하고, 이전 배포본의 INSERT를 깨지 않아야 한다. 이전 스키마가 필요해 DB를 분리한다. */
@Testcontainers(disabledWithoutDocker = true)
class ReactionPushSchemaMigrationTest {

    @Container
    private static final PostgreSQLContainer POSTGRESQL =
            new PostgreSQLContainer(DockerImageName.parse("postgres:18-alpine"));

    @Test
    @DisplayName("V49는 미발송 작업의 기한 기준을 게시 시각으로 채우고 이전 배포본의 INSERT와 새 이벤트 종류를 모두 받는다")
    void backfillsUnsentDeadlineAndKeepsLegacyInsertWorking() {
        flyway("48").clean();
        flyway("48").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGRESQL.getJdbcUrl(),
                POSTGRESQL.getUsername(), POSTGRESQL.getPassword()));
        UUID author = UUID.randomUUID();
        UUID recipient = UUID.randomUUID();
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        Instant publishedAt = Instant.now().minus(3, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MICROS);
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자'), (?, '수신자')", author, recipient);
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id, published_at) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'), ?)", feed, diary, Timestamp.from(publishedAt));
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, recipient);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, 'FID-1', ?)
                """, registration, recipient, UUID.randomUUID(), session);
        UUID pending = legacyJob(jdbc, feed, recipient, registration);
        UUID sent = legacyJob(jdbc, feed, recipient, registration);
        jdbc.update("UPDATE notification_outbox SET status = 'SENT', sent_at = CURRENT_TIMESTAMP WHERE id = ?", sent);

        assertThat(flyway("49").migrate().migrationsExecuted).isEqualTo(1);

        assertThat(jdbc.queryForObject("SELECT deadline_base_at FROM notification_outbox WHERE id = ?",
                OffsetDateTime.class, pending).toInstant()).isEqualTo(publishedAt);
        assertThat(jdbc.queryForObject("SELECT deadline_base_at IS NOT NULL FROM notification_outbox WHERE id = ?",
                Boolean.class, sent)).isTrue();
        // 이전 배포본의 JpaFeedPushOutbox.ENQUEUE는 event_type과 deadline_base_at을 모른다.
        UUID legacy = legacyJob(jdbc, feed, recipient, registration);
        assertThat(jdbc.queryForMap("SELECT event_type, deadline_base_at FROM notification_outbox WHERE id = ?",
                legacy)).satisfies(row -> {
                    assertThat(row.get("event_type")).isEqualTo("FEED_PUBLISHED");
                    assertThat(row.get("deadline_base_at")).isNotNull();
                });
        for (String type : new String[]{"COMMENT_CREATED", "LIKE_DIGEST"}) {
            jdbc.update("""
                    INSERT INTO notification_outbox
                        (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id, deadline_base_at)
                    VALUES (gen_random_uuid(), gen_random_uuid(), ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    """, type, feed, recipient, registration);
        }
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO notification_outbox
                    (id, event_id, event_type, feed_id, recipient_user_id, push_registration_id)
                VALUES (gen_random_uuid(), gen_random_uuid(), 'UNKNOWN', ?, ?, ?)
                """, feed, recipient, registration)).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(jdbc.queryForObject("""
                SELECT convalidated FROM pg_constraint WHERE conname = 'ck_notification_outbox_event_type'
                """, Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("좋아요 묶음은 피드마다 OPEN 하나만 허용하고 상태별 필드 조합을 강제한다")
    void enforcesSingleOpenDigestAndStateFields() {
        flyway("49").clean();
        flyway("49").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGRESQL.getJdbcUrl(),
                POSTGRESQL.getUsername(), POSTGRESQL.getPassword()));
        UUID author = UUID.randomUUID();
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '묶음작성자')", author);
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        String open = """
                INSERT INTO like_push_digests (id, recipient_user_id, feed_id, window_started_at, scheduled_at)
                VALUES (gen_random_uuid(), ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '10 minutes')
                """;
        jdbc.update(open, author, feed);

        assertThatThrownBy(() -> jdbc.update(open, author, feed)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE like_push_digests SET status = 'SENT' WHERE feed_id = ?", feed))
                .isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("""
                UPDATE like_push_digests SET status = 'SENT', like_count = 1, latest_actor_user_id = ?,
                    closed_at = CURRENT_TIMESTAMP WHERE feed_id = ?
                """, author, feed);
        jdbc.update(open, author, feed);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", Integer.class,
                feed)).isEqualTo(2);
    }

    @Test
    @DisplayName("V54~V56은 기존 관계와 피드 작업을 보존하며 팔로우 필드 조합과 탈퇴 정리를 적용한다")
    void upgradesExistingJobsAndEnforcesFollowTargetShape() {
        flyway("53").clean();
        flyway("53").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGRESQL.getJdbcUrl(),
                POSTGRESQL.getUsername(), POSTGRESQL.getPassword()));
        UUID author = UUID.randomUUID();
        UUID recipient = UUID.randomUUID();
        UUID follower = UUID.randomUUID();
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자'), (?, '수신자'), (?, '팔로워')",
                author, recipient, follower);
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, recipient);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, 'FID-1', ?)
                """, registration, recipient, UUID.randomUUID(), session);
        jdbc.update("INSERT INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
                follower, recipient);
        UUID existing = legacyJob(jdbc, feed, recipient, registration);

        assertThat(flyway("56").migrate().migrationsExecuted).isEqualTo(3);

        assertThat(jdbc.queryForObject("SELECT event_id FROM user_follows WHERE follower_id = ?", UUID.class, follower))
                .isNull();
        assertThat(jdbc.queryForObject("SELECT feed_id FROM notification_outbox WHERE id = ?", UUID.class, existing))
                .isEqualTo(feed);
        UUID stillCompatible = legacyJob(jdbc, feed, recipient, registration);
        assertThat(jdbc.queryForObject("SELECT event_type FROM notification_outbox WHERE id = ?", String.class,
                stillCompatible)).isEqualTo("FEED_PUBLISHED");
        assertThat(jdbc.queryForList("""
                SELECT convalidated FROM pg_constraint
                WHERE conname IN ('ck_notification_outbox_target', 'fk_notification_outbox_follow_actor')
                """, Boolean.class)).containsExactly(true, true);
        assertThat(jdbc.queryForObject("SELECT indisvalid FROM pg_index WHERE indexrelid = "
                + "'idx_notification_outbox_follow_actor'::regclass", Boolean.class)).isTrue();

        assertThatThrownBy(() -> targetJob(jdbc, "FOLLOW_CREATED", null, null, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "FOLLOW_CREATED", feed, follower, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "FOLLOW_CREATED", null, recipient, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "FOLLOW_CREATED", null, UUID.randomUUID(), recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "COMMENT_CREATED", null, null, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "UNKNOWN", feed, null, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);

        targetJob(jdbc, "FOLLOW_CREATED", null, follower, recipient, registration);
        jdbc.update("DELETE FROM users WHERE id = ?", follower);

        assertThat(jdbc.queryForList("SELECT id FROM notification_outbox", UUID.class))
                .containsExactlyInAnyOrder(existing, stillCompatible);
    }

    @Test
    @DisplayName("V60~V61은 기존 피드 작업을 보존하고 대상 없는 추천 주제 작업과 날짜별 주제 하나만 허용한다")
    void addsDailyTopicWithoutBreakingExistingJobs() {
        flyway("59").clean();
        flyway("59").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGRESQL.getJdbcUrl(),
                POSTGRESQL.getUsername(), POSTGRESQL.getPassword()));
        UUID author = UUID.randomUUID();
        UUID recipient = UUID.randomUUID();
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자'), (?, '수신자')", author, recipient);
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, recipient);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, 'FID-1', ?)
                """, registration, recipient, UUID.randomUUID(), session);
        UUID existing = legacyJob(jdbc, feed, recipient, registration);

        assertThat(flyway("61").migrate().migrationsExecuted).isEqualTo(2);

        assertThat(jdbc.queryForObject("SELECT feed_id FROM notification_outbox WHERE id = ?", UUID.class, existing))
                .isEqualTo(feed);
        assertThat(jdbc.queryForObject("SELECT convalidated FROM pg_constraint "
                + "WHERE conname = 'ck_notification_outbox_target'", Boolean.class)).isTrue();
        targetJob(jdbc, "DAILY_TOPIC", null, null, recipient, registration);
        targetJob(jdbc, "FOLLOW_CREATED", null, author, recipient, registration);
        assertThatThrownBy(() -> targetJob(jdbc, "DAILY_TOPIC", feed, null, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> targetJob(jdbc, "FEED_PUBLISHED", null, null, recipient, registration))
                .isInstanceOf(DataIntegrityViolationException.class);
        String topic = "INSERT INTO daily_topics (id, topic_date, topic, message, source) "
                + "VALUES (gen_random_uuid(), DATE '2027-01-05', '주제', '문구', 'REGISTERED')";
        jdbc.update(topic);
        assertThatThrownBy(() -> jdbc.update(topic)).isInstanceOf(DataIntegrityViolationException.class);
    }

    private static void targetJob(JdbcTemplate jdbc, String type, UUID feed, UUID actor, UUID recipient,
            UUID registration) {
        jdbc.update("""
                INSERT INTO notification_outbox
                    (id, event_id, event_type, feed_id, follow_actor_user_id, recipient_user_id, push_registration_id)
                VALUES (gen_random_uuid(), gen_random_uuid(), ?, ?, ?, ?, ?)
                """, type, feed, actor, recipient, registration);
    }

    private static UUID legacyJob(JdbcTemplate jdbc, UUID feed, UUID recipient, UUID registration) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO notification_outbox (id, event_id, feed_id, recipient_user_id, push_registration_id)
                VALUES (?, ?, ?, ?, ?)
                """, id, UUID.randomUUID(), feed, recipient, registration);
        return id;
    }

    private static Flyway flyway(String target) {
        return Flyway.configure()
                .dataSource(POSTGRESQL.getJdbcUrl(), POSTGRESQL.getUsername(), POSTGRESQL.getPassword())
                .configuration(Map.of("flyway.postgresql.transactional.lock", "false"))
                .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s';")
                .group(false)
                .target(target)
                .cleanDisabled(false)
                .load();
    }
}
