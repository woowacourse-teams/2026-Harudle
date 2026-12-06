package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.google.firebase.ErrorCode;
import com.google.firebase.IncomingHttpResponse;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.MessagingErrorCode;
import com.harudle.profile.service.port.PublicNicknameReader;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

class FeedPushDeliveryWorkerTest {

    private static final Instant NOW = Instant.parse("2026-10-14T10:00:00Z");

    private JdbcPushDeliveryQueue queue;
    private FcmFeedPushSender sender;
    private FeedPushDeliveryWorker worker;
    private ThreadPoolTaskScheduler scheduler;
    private JdbcPushDeliveryQueue.Claim claim;
    private JdbcPushDeliveryQueue.Target target;
    private PushMessage feedMessage;
    private LikeDigestFixation fixation;
    private PublicNicknameReader nicknames;

    @BeforeEach
    void setUp() {
        queue = mock(JdbcPushDeliveryQueue.class);
        sender = mock(FcmFeedPushSender.class);
        scheduler = mock(ThreadPoolTaskScheduler.class);
        fixation = mock(LikeDigestFixation.class);
        nicknames = mock(PublicNicknameReader.class);
        worker = new FeedPushDeliveryWorker(queue, sender, fixation, nicknames,
                Clock.fixed(NOW, ZoneOffset.UTC), scheduler, new PushWorkerProperties(null));
        claim = new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), UUID.randomUUID(), NOW.plusSeconds(300), 1, NOW.minusSeconds(3600), PushEventType.FEED_PUBLISHED);
        target = new JdbcPushDeliveryQueue.Target("F1", 0, new JdbcPushDeliveryQueue.FeedPublishedContent());
        feedMessage = PushMessageComposer.feedPublished(claim.eventId(), claim.feedId());
        when(queue.claim(NOW)).thenReturn(Optional.of(claim), Optional.empty());
        when(queue.target(claim, NOW)).thenReturn(Optional.of(target));
    }

    @Test
    @DisplayName("유효한 등록은 현재 FID로 FCM에 보내고 수락되면 SENT로 기록한다")
    void sendsAndRecordsAcceptance() throws Exception {
        worker.runBatch();

        verify(queue).expire(NOW);
        verify(sender).send("F1", feedMessage);
        verify(queue).sent(claim, NOW);
    }

    @Test
    @DisplayName("팔로우 작업은 프로필 내용을 기존 발송기로 보내고 수락되면 SENT로 기록한다")
    void sendsProfileNotificationThroughExistingWorker() throws Exception {
        var followClaim = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(), null, claim.registrationId(),
                claim.lockToken(), claim.lockedUntil(), 1, NOW, PushEventType.FOLLOW_CREATED);
        var content = new JdbcPushDeliveryQueue.FollowContent(UUID.randomUUID(), UUID.randomUUID(),
                "하루", NOW.plus(Duration.ofHours(24)));
        when(queue.claim(NOW)).thenReturn(Optional.of(followClaim), Optional.empty());
        when(queue.target(followClaim, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0, content)));

        worker.runBatch();

        verify(sender).send("F1", PushMessageComposer.compose(PushEventType.FOLLOW_CREATED, followClaim.eventId(),
                null, content, null));
        verify(queue).sent(followClaim, NOW);
        verify(fixation, never()).prepare(any(), any());
    }

    @Test
    @DisplayName("팔로우 발송기가 기한 만료를 알리면 작업을 만료시키고 재시도하거나 발송 완료로 기록하지 않는다")
    void expiresFollowWhenSenderReportsDeadline() throws Exception {
        Instant expiresAt = NOW.plusMillis(500);
        var followClaim = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(), null, claim.registrationId(),
                claim.lockToken(), claim.lockedUntil(), 1, expiresAt.minus(Duration.ofHours(24)),
                PushEventType.FOLLOW_CREATED);
        var content = new JdbcPushDeliveryQueue.FollowContent(UUID.randomUUID(), UUID.randomUUID(), "하루", expiresAt);
        AtomicReference<Instant> current = new AtomicReference<>(NOW);
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenAnswer(call -> current.get());
        var timed = new FeedPushDeliveryWorker(queue, sender, fixation, nicknames, clock, scheduler,
                new PushWorkerProperties(null));
        when(queue.claim(NOW)).thenReturn(Optional.of(followClaim));
        when(queue.target(followClaim, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0, content)));
        when(sender.send(eq("F1"), any(PushMessage.class))).thenAnswer(call -> {
            current.set(expiresAt);
            throw new PushSender.DeadlineExceededException();
        });

        timed.runBatch();

        verify(queue).expireClaimed(followClaim, expiresAt);
        verify(queue, never()).retry(any(), any(), any(), any());
        verify(queue, never()).sent(any(), any());
    }

    @ParameterizedTest
    @CsvSource({"1, 300", "300, 1"})
    @DisplayName("팔로우 대상 확인 중 발송 기한이나 작업 점유가 끝나면 보내지 않는다")
    void skipsFollowWhenDeadlineOrLeaseEndsDuringTargetRead(long secondsToDeadline, long secondsToLeaseEnd)
            throws Exception {
        Instant checkedAt = NOW.plusSeconds(1);
        Instant expiresAt = NOW.plusSeconds(secondsToDeadline);
        var followClaim = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(), null, claim.registrationId(),
                claim.lockToken(), NOW.plusSeconds(secondsToLeaseEnd), 1, expiresAt.minus(Duration.ofHours(24)),
                PushEventType.FOLLOW_CREATED);
        var content = new JdbcPushDeliveryQueue.FollowContent(UUID.randomUUID(), UUID.randomUUID(), "하루", expiresAt);
        AtomicReference<Instant> current = new AtomicReference<>(NOW);
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenAnswer(call -> current.get());
        var timed = new FeedPushDeliveryWorker(queue, sender, fixation, nicknames, clock, scheduler,
                new PushWorkerProperties(null));
        when(queue.claim(NOW)).thenReturn(Optional.of(followClaim));
        when(queue.target(followClaim, NOW)).thenAnswer(call -> {
            current.set(checkedAt);
            return Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0, content));
        });

        timed.runBatch();

        verify(queue, times(checkedAt.equals(expiresAt) ? 1 : 0)).expireClaimed(followClaim, checkedAt);
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("새 발송 작업 신호를 받으면 워커를 즉시 실행하도록 예약한다")
    void wakesAfterJobsQueued() {
        worker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());

        verify(scheduler, times(4)).execute(any(Runnable.class));
    }

    @Test
    @DisplayName("워커 하나가 끝난 뒤 새 작업 신호가 오면 빈 자리 하나만 다시 실행한다")
    void refillsAvailableWorkerSlot() {
        worker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());
        ArgumentCaptor<Runnable> tasks = ArgumentCaptor.forClass(Runnable.class);
        verify(scheduler, times(4)).execute(tasks.capture());

        tasks.getAllValues().getFirst().run();
        worker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());

        verify(scheduler, times(5)).execute(any(Runnable.class));
    }

    @Test
    @DisplayName("워커 수를 설정하면 그 수만큼만 실행을 예약한다")
    void wakesConfiguredNumberOfWorkers() {
        FeedPushDeliveryWorker configured = new FeedPushDeliveryWorker(queue, sender, fixation,
                nicknames, Clock.fixed(NOW, ZoneOffset.UTC), scheduler, new PushWorkerProperties(6));

        configured.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());
        configured.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());

        verify(scheduler, times(6)).execute(any(Runnable.class));
    }

    @Test
    @DisplayName("설정한 워커 수만큼 같은 피드의 기기별 작업을 동시에 보내고 중복 신호에도 더 늘리지 않는다")
    void sendsConfiguredNumberOfJobsInParallel() throws Exception {
        int workers = 6;
        PushWorkerProperties properties = new PushWorkerProperties(workers);
        ThreadPoolTaskScheduler parallelScheduler = new FirebaseMessagingConfiguration(
                new PushSenderProperties(null, null, null)).pushTaskScheduler(properties);
        parallelScheduler.initialize();
        assertThat(parallelScheduler.getScheduledThreadPoolExecutor().getCorePoolSize()).isEqualTo(workers);
        FeedPushDeliveryWorker parallelWorker = new FeedPushDeliveryWorker(queue, sender, fixation,
                nicknames, Clock.fixed(NOW, ZoneOffset.UTC), parallelScheduler, properties);
        AtomicInteger claims = new AtomicInteger();
        when(queue.claim(NOW)).thenAnswer(invocation -> {
            if (claims.incrementAndGet() > workers) return Optional.empty();
            return Optional.of(new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), claim.eventId(),
                    claim.feedId(), claim.registrationId(), UUID.randomUUID(),
                    claim.lockedUntil(), 1, claim.deadlineBaseAt(), PushEventType.FEED_PUBLISHED));
        });
        when(queue.target(any(), eq(NOW))).thenReturn(Optional.of(target));
        CountDownLatch sending = new CountDownLatch(workers);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch completed = new CountDownLatch(workers);
        when(sender.send("F1", feedMessage)).thenAnswer(invocation -> {
            sending.countDown();
            assertThat(release.await(5, TimeUnit.SECONDS)).isTrue();
            return "accepted";
        });
        when(queue.sent(any(), eq(NOW))).thenAnswer(invocation -> {
            completed.countDown();
            return true;
        });
        try {
            parallelWorker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());
            parallelWorker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());
            try {
                assertThat(sending.await(5, TimeUnit.SECONDS)).isTrue();
            } finally {
                release.countDown();
            }
            assertThat(completed.await(5, TimeUnit.SECONDS)).isTrue();
        } finally {
            release.countDown();
            parallelScheduler.shutdown();
        }
        verify(sender, times(workers)).send("F1", feedMessage);
        verify(queue, times(workers)).sent(any(), eq(NOW));
    }

    @Test
    @DisplayName("즉시 실행 예약에 실패해도 피드 게시 결과를 바꾸지 않는다")
    void keepsPublishResultWhenWakeupFails() {
        doThrow(new IllegalStateException("scheduler stopped"))
                .when(scheduler).execute(any(Runnable.class));

        worker.onJobsQueued(new JpaFeedPushOutbox.JobsQueued());

        verify(scheduler).execute(any(Runnable.class));
    }

    @Test
    @DisplayName("발송 중 스레드가 인터럽트되면 선점한 작업만 재시도로 돌리고 다음 작업은 선점하지 않는다")
    void stopsClaimingAfterInterrupt() throws Exception {
        when(queue.claim(NOW)).thenReturn(Optional.of(claim), Optional.of(claim));
        when(sender.send("F1", feedMessage)).thenAnswer(invocation -> {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("가짜 푸시 발송 대기가 중단됐습니다.");
        });

        try {
            assertThat(worker.runBatch()).isFalse();
        } finally {
            Thread.interrupted();
        }

        verify(queue, times(1)).claim(NOW);
        verify(sender, times(1)).send("F1", feedMessage);
        verify(queue, never()).sent(any(), any());
    }

    @Test
    @DisplayName("발송 작업이 100건을 넘으면 다음 주기를 기다리지 않고 남은 작업을 처리한다")
    void drainsMoreThanOneBatch() throws Exception {
        AtomicInteger calls = new AtomicInteger();
        when(queue.claim(NOW)).thenAnswer(invocation -> {
            if (calls.getAndIncrement() == 101) {
                return Optional.empty();
            }
            return Optional.of(new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), claim.eventId(),
                    claim.feedId(), claim.registrationId(), UUID.randomUUID(),
                    claim.lockedUntil(), 1, claim.deadlineBaseAt(), PushEventType.FEED_PUBLISHED));
        });
        when(queue.target(any(), eq(NOW))).thenReturn(Optional.of(target));

        worker.drain();

        verify(sender, times(101)).send("F1", feedMessage);
        verify(queue, times(102)).claim(NOW);
    }

    @Test
    @DisplayName("전송 직전에 수신 대상이 사라지면 FCM을 호출하지 않고 작업을 취소한다")
    void cancelsMissingTarget() throws Exception {
        when(queue.target(claim, NOW)).thenReturn(Optional.empty());

        worker.runBatch();

        verify(queue).cancel(claim, NOW);
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("일시 오류는 10초 이후 다른 시각으로 재시도하고 같은 eventId를 사용한다")
    void retriesTemporaryError() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.UNAVAILABLE, ErrorCode.UNAVAILABLE);
        when(sender.send("F1", feedMessage))
                .thenThrow(exception);

        worker.runBatch();

        ArgumentCaptor<Instant> next = ArgumentCaptor.forClass(Instant.class);
        verify(queue).retry(eq(claim), next.capture(), eq("UNAVAILABLE"), eq(NOW));
        assertThat(next.getValue()).isBetween(NOW.plusSeconds(10), NOW.plusSeconds(20));
        verify(sender).send("F1", feedMessage);
    }

    @Test
    @DisplayName("전송 중 예외로 FCM 결과를 모르면 작업을 다시 예약한다")
    void retriesUnknownSendResult() throws Exception {
        when(sender.send("F1", feedMessage))
                .thenThrow(new IllegalStateException("전송 결과를 확인하지 못함"));

        worker.runBatch();

        verify(queue).retry(eq(claim), any(Instant.class), eq("SEND_EXCEPTION"), eq(NOW));
        verify(queue, never()).sent(claim, NOW);
    }

    @Test
    @DisplayName("FCM이 Retry-After를 주면 그 시각보다 먼저 재시도하지 않는다")
    void respectsRetryAfter() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.UNAVAILABLE, ErrorCode.UNAVAILABLE);
        IncomingHttpResponse response = mock(IncomingHttpResponse.class);
        when(response.getHeaders()).thenReturn(Map.of("retry-after", "120"));
        when(exception.getHttpResponse()).thenReturn(response);
        when(sender.send("F1", feedMessage)).thenThrow(exception);

        worker.runBatch();

        verify(queue).retry(claim, NOW.plusSeconds(120), "UNAVAILABLE", NOW);
    }

    @Test
    @DisplayName("FCM 전송량 제한은 Retry-After가 없어도 최소 60초 뒤에 재시도한다")
    void waitsOnQuotaError() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.QUOTA_EXCEEDED, ErrorCode.RESOURCE_EXHAUSTED);
        when(sender.send("F1", feedMessage))
                .thenThrow(exception);

        worker.runBatch();

        verify(queue).retry(claim, NOW.plusSeconds(60), "QUOTA_EXCEEDED", NOW);
    }

    @Test
    @DisplayName("다음 재시도가 게시 후 24시간을 넘으면 다시 예약하지 않고 종료한다")
    void stopsRetryAtDeadline() throws Exception {
        JdbcPushDeliveryQueue.Claim nearDeadline = new JdbcPushDeliveryQueue.Claim(claim.id(),
                claim.eventId(), claim.feedId(), claim.registrationId(), claim.lockToken(),
                claim.lockedUntil(), 1, NOW.minus(Duration.ofHours(24)).plusSeconds(5), PushEventType.FEED_PUBLISHED);
        FirebaseMessagingException exception = error(MessagingErrorCode.UNAVAILABLE, ErrorCode.UNAVAILABLE);
        when(queue.claim(NOW)).thenReturn(Optional.of(nearDeadline), Optional.empty());
        when(queue.target(nearDeadline, NOW)).thenReturn(Optional.of(target));
        when(sender.send("F1", feedMessage)).thenThrow(exception);

        worker.runBatch();

        verify(queue).expireClaimed(nearDeadline, NOW);
        verify(queue, never()).retry(eq(nearDeadline), any(), any(), any());
    }

    @Test
    @DisplayName("다시 보내도 해결되지 않는 FCM 오류는 FAILED로 끝낸다")
    void failsPermanentError() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.INVALID_ARGUMENT, ErrorCode.INVALID_ARGUMENT);
        when(sender.send("F1", feedMessage))
                .thenThrow(exception);

        worker.runBatch();

        verify(queue).fail(claim, "INVALID_ARGUMENT", NOW);
        verify(queue, never()).retry(eq(claim), any(), any(), any());
    }

    @Test
    @DisplayName("무효 FID가 그대로면 해당 등록과 미발송 작업을 해제한다")
    void revokesUnregisteredFid() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.UNREGISTERED, ErrorCode.NOT_FOUND);
        when(sender.send("F1", feedMessage))
                .thenThrow(exception);
        when(queue.revokeUnregistered(claim, target, NOW)).thenReturn(true);

        worker.runBatch();

        verify(queue).revokeUnregistered(claim, target, NOW);
        verify(queue, never()).retry(eq(claim), any(), any(), any());
    }

    @Test
    @DisplayName("FCM 전송 중 FID가 바뀌면 새 등록을 유지하고 같은 작업을 재시도한다")
    void retriesWhenFidChanged() throws Exception {
        FirebaseMessagingException exception = error(MessagingErrorCode.UNREGISTERED, ErrorCode.NOT_FOUND);
        when(sender.send("F1", feedMessage))
                .thenThrow(exception);
        when(queue.target(claim, NOW)).thenReturn(Optional.of(target),
                Optional.of(new JdbcPushDeliveryQueue.Target("F2", 1, new JdbcPushDeliveryQueue.FeedPublishedContent())));

        worker.runBatch();

        verify(queue).revokeUnregistered(claim, target, NOW);
        verify(queue).retry(eq(claim), any(Instant.class), eq("UNREGISTERED_OLD_FID"), eq(NOW));
        verify(queue, never()).cancel(claim, NOW);
    }

    @Test
    @DisplayName("24시간이 지났거나 점유 시간이 끝났으면 새 FCM 요청을 시작하지 않는다")
    void skipsExpiredClaims() throws Exception {
        JdbcPushDeliveryQueue.Claim old = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1,
                NOW.minus(Duration.ofHours(24)), PushEventType.FEED_PUBLISHED);
        when(queue.claim(NOW)).thenReturn(Optional.of(old), Optional.empty());
        worker.runBatch();
        verify(queue).expireClaimed(old, NOW);

        JdbcPushDeliveryQueue.Claim leaseExpired = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), NOW, 1, claim.deadlineBaseAt(), PushEventType.FEED_PUBLISHED);
        when(queue.claim(NOW)).thenReturn(Optional.of(leaseExpired), Optional.empty());
        worker.runBatch();
        verify(sender, never()).send(any(), any());
        verify(queue, never()).cancel(leaseExpired, NOW);
    }

    @Test
    @DisplayName("좋아요 묶음은 고정이 끝나야 보내고 SKIPPED, LOST, 고정 실패면 FCM을 호출하지 않는다")
    void sendsLikeDigestOnlyAfterFixation() throws Exception {
        JdbcPushDeliveryQueue.Claim digest = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        for (LikeDigestFixation.DigestPreparation result : new LikeDigestFixation.DigestPreparation[]{
                LikeDigestFixation.DigestPreparation.SKIPPED, LikeDigestFixation.DigestPreparation.LOST}) {
            when(queue.claim(NOW)).thenReturn(Optional.of(digest), Optional.empty());
            when(fixation.prepare(digest, NOW)).thenReturn(result);
            worker.runBatch();
        }
        when(queue.claim(NOW)).thenReturn(Optional.of(digest), Optional.empty());
        when(fixation.prepare(digest, NOW)).thenThrow(new IllegalStateException("교착 상태 재시도 실패"));
        worker.runBatch();

        verify(queue, never()).target(eq(digest), any());
        verify(queue, never()).cancel(eq(digest), any());
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("점유한 묶음 작업이 이미 기한을 넘겼으면 고정하지 않고 묶음을 닫는 만료 경로로 끝낸다")
    void expiresClaimedDigestPastDeadlineThroughDigestPath() throws Exception {
        JdbcPushDeliveryQueue.Claim digest = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1,
                NOW.minus(Duration.ofHours(24)), PushEventType.LIKE_DIGEST);
        when(queue.claim(NOW)).thenReturn(Optional.of(digest), Optional.empty());

        worker.runBatch();

        verify(queue).expireClaimed(digest, NOW);
        verify(queue, never()).fail(any(), any(), any());
        verify(fixation, never()).prepare(any(), any());
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("묶음 고정에 걸린 시간 동안 기한을 넘겼으면 보내지 않고 만료로 끝낸다")
    void expiresDigestWhenDeadlinePassesDuringFixation() throws Exception {
        JdbcPushDeliveryQueue.Claim digest = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1,
                NOW.minus(Duration.ofHours(24)).plusSeconds(1), PushEventType.LIKE_DIGEST);
        Instant afterFixation = NOW.plusSeconds(2);
        AtomicReference<Instant> current = new AtomicReference<>(NOW);
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenAnswer(call -> current.get());
        FeedPushDeliveryWorker timed = new FeedPushDeliveryWorker(queue, sender, fixation, nicknames, clock, scheduler,
                new PushWorkerProperties(null));
        when(queue.claim(NOW)).thenReturn(Optional.of(digest));
        when(fixation.prepare(digest, NOW)).thenAnswer(call -> {
            current.set(afterFixation);
            return LikeDigestFixation.DigestPreparation.READY;
        });

        timed.runBatch();

        verify(queue).expireClaimed(digest, afterFixation);
        verify(queue, never()).target(eq(digest), any());
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("닉네임은 닉네임 전용 조회로만 읽는다")
    void readsNicknameOnlyThroughNicknameReader() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim comment = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.COMMENT_CREATED);
        when(queue.claim(NOW)).thenReturn(Optional.of(comment), Optional.empty());
        when(queue.target(comment, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.CommentContent(actor, true))));
        when(nicknames.findNickname(actor)).thenReturn(Optional.of("하루"));

        worker.runBatch();

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(eq("F1"), sent.capture());
        assertThat(sent.getValue().body()).startsWith("하루님이");
        verify(nicknames).findNickname(actor);
    }

    @Test
    @DisplayName("좋아요 묶음 고정 뒤에는 발송 시점 닉네임과 고정 개수로 보낸다")
    void sendsFixedDigestWithCurrentNickname() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim digest = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        JdbcPushDeliveryQueue.Target digestTarget = new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(3, actor, true));
        when(queue.claim(NOW)).thenReturn(Optional.of(digest), Optional.empty());
        when(fixation.prepare(digest, NOW)).thenReturn(LikeDigestFixation.DigestPreparation.READY);
        when(queue.target(digest, NOW)).thenReturn(Optional.of(digestTarget));
        when(nicknames.findNickname(actor)).thenReturn(Optional.of("하루"));

        worker.runBatch();

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(eq("F1"), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo("하루님 외 2명이 좋아요를 눌렀어요.");
        verify(queue).sent(digest, NOW);
    }

    @Test
    @DisplayName("댓글 작성자 닉네임이 비어 있으면 보내지 않고 다시 시도한다")
    void retriesCommentWhenNicknameIsMissing() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim comment = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.COMMENT_CREATED);
        when(queue.claim(NOW)).thenReturn(Optional.of(comment), Optional.empty());
        when(queue.target(comment, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.CommentContent(actor, false))));
        when(nicknames.findNickname(actor)).thenReturn(Optional.empty());

        worker.runBatch();

        verify(sender, never()).send(any(), any());
        verify(queue).retry(eq(comment), any(), eq("NICKNAME_UNAVAILABLE"), eq(NOW));
        verify(queue, never()).sent(any(), any());
        verify(queue, never()).cancel(any(), any());
    }

    @Test
    @DisplayName("좋아요가 1개이고 누른 사람을 밝힐 수 없으면 보내지 않는다")
    void cancelsSingleLikeWithoutNickname() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim digest = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        when(queue.claim(NOW)).thenReturn(Optional.of(digest), Optional.empty());
        when(fixation.prepare(digest, NOW)).thenReturn(LikeDigestFixation.DigestPreparation.READY);
        when(queue.target(digest, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(1, actor, false))));

        worker.runBatch();

        verify(sender, never()).send(any(), any());
        verify(queue).cancel(digest, NOW);
        verify(nicknames, never()).findNickname(any());
    }

    @Test
    @DisplayName("닉네임 조회 중 오류가 나면 댓글과 좋아요 모두 보내거나 취소하지 않고 다시 시도한다")
    void retriesEveryTypeWhenNicknameLookupFails() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim comment = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.COMMENT_CREATED);
        JdbcPushDeliveryQueue.Claim single = new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), claim.eventId(),
                claim.feedId(), claim.registrationId(), UUID.randomUUID(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        JdbcPushDeliveryQueue.Claim many = new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), claim.eventId(),
                claim.feedId(), claim.registrationId(), UUID.randomUUID(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        when(queue.claim(NOW)).thenReturn(Optional.of(comment), Optional.of(single), Optional.of(many),
                Optional.empty());
        when(fixation.prepare(any(), eq(NOW))).thenReturn(LikeDigestFixation.DigestPreparation.READY);
        when(queue.target(comment, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F0", 0,
                new JdbcPushDeliveryQueue.CommentContent(actor, true))));
        when(queue.target(single, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(1, actor, true))));
        when(queue.target(many, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F2", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(3, actor, true))));
        when(nicknames.findNickname(actor)).thenThrow(new IllegalStateException("닉네임 조회 실패"));

        worker.runBatch();

        verify(sender, never()).send(any(), any());
        verify(queue).retry(eq(comment), any(), eq("NICKNAME_LOOKUP_FAILED"), eq(NOW));
        verify(queue).retry(eq(single), any(), eq("NICKNAME_LOOKUP_FAILED"), eq(NOW));
        verify(queue).retry(eq(many), any(), eq("NICKNAME_LOOKUP_FAILED"), eq(NOW));
        verify(queue, never()).cancel(any(), any());
        verify(queue, never()).sent(any(), any());
    }

    @Test
    @DisplayName("좋아요를 누른 사람의 닉네임이 없으면 1개는 보내지 않고, 여러 개면 인원만 적어 보낸다")
    void handlesMissingLikeNicknameByCount() throws Exception {
        UUID actor = UUID.randomUUID();
        JdbcPushDeliveryQueue.Claim single = new JdbcPushDeliveryQueue.Claim(claim.id(), claim.eventId(),
                claim.feedId(), claim.registrationId(), claim.lockToken(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        JdbcPushDeliveryQueue.Claim many = new JdbcPushDeliveryQueue.Claim(UUID.randomUUID(), claim.eventId(),
                claim.feedId(), claim.registrationId(), UUID.randomUUID(), claim.lockedUntil(), 1, NOW,
                PushEventType.LIKE_DIGEST);
        when(queue.claim(NOW)).thenReturn(Optional.of(single), Optional.of(many), Optional.empty());
        when(fixation.prepare(any(), eq(NOW))).thenReturn(LikeDigestFixation.DigestPreparation.READY);
        when(queue.target(single, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F1", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(1, actor, true))));
        when(queue.target(many, NOW)).thenReturn(Optional.of(new JdbcPushDeliveryQueue.Target("F2", 0,
                new JdbcPushDeliveryQueue.LikeDigestContent(3, actor, true))));
        when(nicknames.findNickname(actor)).thenReturn(Optional.empty());

        worker.runBatch();

        verify(queue).cancel(single, NOW);
        verify(sender, never()).send(eq("F1"), any());
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(eq("F2"), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo("3명이 좋아요를 눌렀어요.");
        verify(queue).sent(many, NOW);
    }

    private FirebaseMessagingException error(MessagingErrorCode messaging, ErrorCode general) {
        FirebaseMessagingException exception = mock(FirebaseMessagingException.class);
        when(exception.getMessagingErrorCode()).thenReturn(messaging);
        when(exception.getErrorCode()).thenReturn(general);
        return exception;
    }
}
