package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.entry;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;

import com.harudle.category.service.port.CategoryReader;
import com.harudle.dailytopic.domain.DailyTopicSchedule;
import com.harudle.dailytopic.domain.FallbackDailyTopic;
import com.harudle.dailytopic.repository.DailyTopicRepository;
import com.harudle.dailytopic.service.DailyTopicDispatchService;
import com.harudle.dailytopic.service.DailyTopicRegistrationService;
import com.harudle.dailytopic.service.exception.DailyTopicAlreadyRegisteredException;
import com.harudle.dailytopic.service.exception.DailyTopicRegistrationClosedException;
import com.harudle.profile.service.port.PublicNicknameReader;
import com.harudle.profile.service.port.PublicProfileReader;
import com.harudle.push.infrastructure.PushMessage.DiaryWriteDestination;
import com.harudle.push.service.port.DailyTopicPushOutbox;
import com.harudle.support.ServiceIntegrationTestSupport;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * 추천 주제의 등록, 작업 생성과 발송을 실제 DB와 큐로 확인한다. FCM 호출만 mock이다.
 * 설정은 FeedPushFlowIntegrationTest와 같아 같은 컨텍스트를 재사용한다.
 */
@Testcontainers(disabledWithoutDocker = true)
class DailyTopicPushFlowIntegrationTest extends ServiceIntegrationTestSupport {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transactions;
    @Autowired private DailyTopicRepository topics;
    @Autowired private DailyTopicPushOutbox outbox;
    @Autowired private JdbcPushDeliveryQueue queue;
    @Autowired private LikeDigestFixation fixation;
    @Autowired private PublicNicknameReader nicknames;
    @MockitoBean private CategoryReader categories;
    @MockitoBean private PublicProfileReader profiles;
    @MockitoBean private FcmFeedPushSender sender;

    // 기기 유효성은 DB의 현재 시각으로도 확인하므로 고정 날짜 대신 내일을 쓴다.
    private final LocalDate date = DailyTopicSchedule.dateAt(Instant.now()).plusDays(1);
    private final Instant start = DailyTopicSchedule.startsAt(date);
    private final Instant end = DailyTopicSchedule.endsAt(date);
    private final List<UUID> users = new ArrayList<>();

    @AfterEach
    void tearDown() {
        for (UUID user : users) {
            jdbc.update("DELETE FROM moderation_states WHERE target_type = 'USER' AND target_id = ?", user);
            jdbc.update("DELETE FROM users WHERE id = ?", user);
        }
        jdbc.update("DELETE FROM daily_topics WHERE topic_date = ?", date);
        reset(sender);
    }

    @Test
    @DisplayName("같은 내용의 재등록은 받아들이고 다른 내용은 거절하며 처음 등록한 주제를 유지한다")
    void keepsFirstRegistration() {
        assertThat(registerAt(start.minusSeconds(60), "주제", "문구")).isTrue();
        assertThat(registerAt(start.minusSeconds(30), "주제", "문구")).isFalse();
        assertThatThrownBy(() -> registerAt(start.minusSeconds(20), "주제", "다른 문구"))
                .isInstanceOf(DailyTopicAlreadyRegisteredException.class);

        assertThat(jdbc.queryForList("SELECT message FROM daily_topics WHERE topic_date = ?", String.class, date))
                .containsExactly("문구");
    }

    @Test
    @DisplayName("오후 8시가 되면 새 주제와 같은 내용의 재전송을 모두 거절한다")
    void closesRegistrationAtEight() {
        registerAt(start.minusMillis(1), "주제", "문구");

        assertThatThrownBy(() -> registerAt(start, "주제", "문구"))
                .isInstanceOf(DailyTopicRegistrationClosedException.class);
    }

    @Test
    @DisplayName("서로 다른 주제를 동시에 등록하면 하나만 저장한다")
    void storesOnlyOneOfConcurrentRegistrations() throws Exception {
        List<Object> results = concurrently(
                () -> registerAt(start.minusSeconds(60), "주제1", "문구1"),
                () -> registerAt(start.minusSeconds(60), "주제2", "문구2"));

        assertThat(results).containsOnlyOnce(true);
        assertThat(results).filteredOn(DailyTopicAlreadyRegisteredException.class::isInstance).hasSize(1);
        assertThat(count("SELECT count(*) FROM daily_topics WHERE topic_date = ?", date)).isEqualTo(1);
    }

    @Test
    @DisplayName("오후 8시 전에는 작업을 만들지 않고 8시부터 유효한 모든 기기에 하나씩 만들어 보낸다")
    void sendsRegisteredTopicToEveryDevice() throws Exception {
        UUID first = member();
        UUID second = member();
        String firstPhone = device(first);
        String firstTablet = device(first);
        String secondPhone = device(second);
        registerAt(start.minusSeconds(60), "주제", "등록한 문구");

        assertThat(dispatchAt(start.minusMillis(1))).isEmpty();
        assertThat(dispatchAt(start)).hasValue(3);
        runWorkerAt(start.plusSeconds(1));

        UUID topicId = topicId();
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(eq(firstPhone), sent.capture());
        verify(sender).send(eq(firstTablet), any());
        verify(sender).send(eq(secondPhone), any());
        PushMessage message = sent.getValue();
        assertThat(message.title()).isEqualTo("오늘의 추천 주제");
        assertThat(message.body()).isEqualTo("등록한 문구");
        assertThat(message.destination()).isEqualTo(new DiaryWriteDestination(end));
        assertThat(message.data()).containsOnly(entry("type", "DAILY_TOPIC"),
                entry("eventId", topicId.toString()),
                entry("topicDate", date.toString()));
        assertThat(jobStatuses()).containsExactly("SENT", "SENT", "SENT");
    }

    @Test
    @DisplayName("등록된 주제가 없으면 예비 주제를 확정하고 이후 등록으로 바꿀 수 없다")
    void fixesFallbackTopic() throws Exception {
        String fid = device(member());

        assertThat(dispatchAt(start)).hasValue(1);
        assertThatThrownBy(() -> registerAt(start.plusSeconds(1), "늦은 주제", "늦은 문구"))
                .isInstanceOf(DailyTopicRegistrationClosedException.class);
        runWorkerAt(start.plusSeconds(2));

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(eq(fid), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo(FallbackDailyTopic.of(date).message());
        assertThat(jdbc.queryForObject("SELECT source FROM daily_topics WHERE topic_date = ?", String.class, date))
                .isEqualTo("FALLBACK");
    }

    @Test
    @DisplayName("여러 번 또는 동시에 실행해도 기기마다 작업을 하나만 만들고 이후 등록한 기기에는 보내지 않는다")
    void dispatchesOncePerDay() throws Exception {
        device(member());

        List<Object> results = concurrently(() -> dispatchAt(start), () -> dispatchAt(start));
        device(member());

        assertThat(results).containsExactlyInAnyOrder(OptionalInt.of(1), OptionalInt.empty());
        assertThat(dispatchAt(start.plusSeconds(60))).isEmpty();
        assertThat(jobStatuses()).containsExactly("PENDING");
    }

    @Test
    @DisplayName("8시에 실행하지 못했으면 9시 전까지 만들고 9시부터는 만들지 않는다")
    void recoversOnlyBeforeNine() {
        device(member());

        assertThat(dispatchAt(end)).isEmpty();
        assertThat(count("SELECT count(*) FROM daily_topics WHERE topic_date = ?", date)).isZero();
        assertThat(dispatchAt(end.minusMillis(1))).hasValue(1);
    }

    @Test
    @DisplayName("9시까지 보내지 못한 작업은 발송하지 않고 만료한다")
    void expiresUnsentJobsAtNine() throws Exception {
        device(member());
        dispatchAt(start);

        runWorkerAt(end);

        verify(sender, never()).send(any(), any());
        assertThat(jobStatuses()).containsExactly("FAILED");
    }

    @Test
    @DisplayName("푸시 해제, 로그아웃, 토큰 만료, 탈퇴, 이용 정지 상태의 기기에는 작업을 만들지 않는다")
    void excludesInvalidDevices() {
        String active = device(member());
        String revoked = device(member());
        jdbc.update("UPDATE push_registrations SET revoked_at = CURRENT_TIMESTAMP WHERE recipient_value = ?", revoked);
        UUID loggedOut = member();
        device(loggedOut);
        jdbc.update("UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?", loggedOut);
        UUID expired = member();
        device(expired);
        jdbc.update("""
                UPDATE refresh_tokens SET created_at = CURRENT_TIMESTAMP - INTERVAL '2 days',
                    expires_at = CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE user_id = ?
                """, expired);
        UUID withdrawn = member();
        device(withdrawn);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", withdrawn);
        UUID suspended = member();
        device(suspended);
        restrict(suspended);

        assertThat(dispatchAt(start)).hasValue(1);

        assertThat(jdbc.queryForList("""
                SELECT r.recipient_value FROM notification_outbox o
                JOIN push_registrations r ON r.id = o.push_registration_id WHERE o.event_id = ?
                """, String.class, topicId())).containsExactly(active);
    }

    @Test
    @DisplayName("작업을 만든 뒤 로그아웃한 기기에는 발송하지 않고 취소한다")
    void cancelsWhenDeviceBecomesInvalidBeforeSending() throws Exception {
        UUID user = member();
        device(user);
        dispatchAt(start);
        jdbc.update("UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?", user);

        runWorkerAt(start.plusSeconds(1));

        verify(sender, never()).send(any(), any());
        assertThat(jobStatuses()).containsExactly("CANCELLED");
    }

    private boolean registerAt(Instant now, String topic, String message) {
        var service = new DailyTopicRegistrationService(topics, fixed(now));
        return Boolean.TRUE.equals(transactions.execute(status -> service.register(date, topic, message)));
    }

    private OptionalInt dispatchAt(Instant now) {
        var service = new DailyTopicDispatchService(topics, outbox, fixed(now));
        return transactions.execute(status -> service.dispatchToday());
    }

    private void runWorkerAt(Instant now) {
        new FeedPushDeliveryWorker(queue, sender, fixation, nicknames, fixed(now),
                mock(ThreadPoolTaskScheduler.class), new PushWorkerProperties(null)).runBatch();
    }

    /** 두 작업을 동시에 시작하고 결과 또는 예외를 모은다. */
    private static List<Object> concurrently(Callable<?> first, Callable<?> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            List<Future<Object>> futures = new ArrayList<>();
            for (Callable<?> task : List.of(first, second)) {
                futures.add(executor.submit(() -> {
                    ready.countDown();
                    ready.await(5, TimeUnit.SECONDS);
                    try {
                        return task.call();
                    } catch (RuntimeException exception) {
                        return exception;
                    }
                }));
            }
            List<Object> results = new ArrayList<>();
            for (Future<Object> future : futures) {
                results.add(future.get(20, TimeUnit.SECONDS));
            }
            return results;
        }
    }

    private UUID member() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '추천주제')", id);
        users.add(id);
        return id;
    }

    private String device(UUID user) {
        UUID session = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        String fid = "FID-" + registration;
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, user);
        jdbc.update("""
                INSERT INTO refresh_tokens (user_id, token_hash, expires_at, session_id)
                VALUES (?, ?, CURRENT_TIMESTAMP + INTERVAL '30 days', ?)
                """, user, UUID.randomUUID().toString().replace("-", "").repeat(2), session);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, ?, ?)
                """, registration, user, UUID.randomUUID(), fid, session);
        return fid;
    }

    private void restrict(UUID user) {
        jdbc.update("INSERT INTO moderation_states (target_type, target_id, restricted, version, reason, changed_at) "
                        + "VALUES ('USER', ?, true, 1, '테스트', CURRENT_TIMESTAMP)",
                user);
    }

    private UUID topicId() {
        return jdbc.queryForObject("SELECT id FROM daily_topics WHERE topic_date = ?", UUID.class, date);
    }

    private List<String> jobStatuses() {
        return jdbc.queryForList("SELECT status FROM notification_outbox WHERE event_id = ?", String.class, topicId());
    }

    private int count(String sql, Object... arguments) {
        return jdbc.queryForObject(sql, Integer.class, arguments);
    }

    private static Clock fixed(Instant now) {
        return Clock.fixed(now, ZoneOffset.UTC);
    }
}
