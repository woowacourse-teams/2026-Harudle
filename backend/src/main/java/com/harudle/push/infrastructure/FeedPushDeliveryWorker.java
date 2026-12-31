package com.harudle.push.infrastructure;

import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.MessagingErrorCode;
import com.harudle.profile.service.port.PublicNicknameReader;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.CommentContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.LikeDigestContent;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 피드, 댓글, 좋아요 묶음, 팔로우, 추천 주제 작업을 같은 큐에서 처리한다. */
@Component
@ConditionalOnProperty(prefix = "harudle.push.fcm", name = "enabled", havingValue = "true")
class FeedPushDeliveryWorker {

    private static final Logger log = LoggerFactory.getLogger(FeedPushDeliveryWorker.class);
    private static final int BATCH_SIZE = 100;

    private final JdbcPushDeliveryQueue queue;
    private final PushSender sender;
    private final LikeDigestFixation fixation;
    private final PublicNicknameReader nicknames;
    private final Clock clock;
    private final ThreadPoolTaskScheduler scheduler;
    private final FcmRetryPolicy retryPolicy = new FcmRetryPolicy();
    private final AtomicInteger activeWorkers = new AtomicInteger();
    private final int workerCount;

    FeedPushDeliveryWorker(JdbcPushDeliveryQueue queue, PushSender sender, LikeDigestFixation fixation,
                           PublicNicknameReader nicknames,
                           @Qualifier("serviceClock") Clock clock,
                           @Qualifier("pushTaskScheduler") ThreadPoolTaskScheduler scheduler,
                           PushWorkerProperties properties) {
        this.queue = queue;
        this.sender = sender;
        this.fixation = fixation;
        this.nicknames = nicknames;
        this.clock = clock;
        this.scheduler = scheduler;
        this.workerCount = properties.count();
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onJobsQueued(JpaFeedPushOutbox.JobsQueued event) {
        startDrains();
    }

    @Scheduled(fixedDelayString = "${harudle.push.worker.interval:30s}",
            initialDelayString = "${harudle.push.worker.interval:30s}", scheduler = "pushTaskScheduler")
    void checkPending() {
        startDrains();
    }

    private void startDrains() {
        for (int i = 0; i < workerCount; i++) {
            if (!startWorker()) {
                return;
            }
        }
    }

    private boolean startWorker() {
        if (activeWorkers.getAndUpdate(count -> Math.min(workerCount, count + 1)) == workerCount) {
            return false;
        }
        try {
            scheduler.execute(this::drainAndRelease);
            return true;
        } catch (RuntimeException exception) {
            activeWorkers.decrementAndGet();
            log.warn("푸시 워커를 실행하지 못했습니다. 다음 주기 확인에서 다시 처리합니다.", exception);
            return false;
        }
    }

    private void drainAndRelease() {
        try {
            drain();
        } catch (RuntimeException exception) {
            log.warn("푸시 워커가 중단됐습니다. 다음 주기 확인에서 다시 처리합니다.", exception);
        } finally {
            activeWorkers.decrementAndGet();
        }
    }

    void drain() {
        boolean fullBatch;
        do {
            fullBatch = runBatch();
        } while (fullBatch);
    }

    boolean runBatch() {
        queue.expire(clock.instant());
        for (int processed = 0; processed < BATCH_SIZE; processed++) {
            // 종료 중 인터럽트된 스레드는 대기 없이 발송이 실패하므로 남은 작업을 더 선점하지 않는다.
            if (Thread.currentThread().isInterrupted()) {
                return false;
            }
            Optional<JdbcPushDeliveryQueue.Claim> claim = queue.claim(clock.instant());
            if (claim.isEmpty()) {
                return false;
            }
            deliver(claim.orElseThrow());
        }
        return true;
    }

    private void deliver(JdbcPushDeliveryQueue.Claim claim) {
        Instant now = clock.instant();
        if (!now.isBefore(claim.expiresAt())) {
            queue.expireClaimed(claim, now);
            return;
        }
        if (!now.isBefore(claim.lockedUntil())) {
            return;
        }
        if (claim.eventType() == PushEventType.LIKE_DIGEST) {
            if (!prepareDigest(claim, now)) {
                return;
            }
            // 고정 트랜잭션이 걸린 시간만큼 기한을 넘겼을 수 있으므로 시각을 다시 읽는다.
            now = clock.instant();
            if (!now.isBefore(claim.expiresAt())) {
                queue.expireClaimed(claim, now);
                return;
            }
        }
        sendToCurrentTarget(claim, now);
    }

    private boolean prepareDigest(JdbcPushDeliveryQueue.Claim claim, Instant now) {
        try {
            return fixation.prepare(claim, now) == LikeDigestFixation.DigestPreparation.READY;
        } catch (RuntimeException exception) {
            // 작업을 그대로 두면 점유 만료 뒤 다음 주기에 다시 처리한다.
            log.warn("좋아요 묶음을 고정하지 못했습니다. jobId={} exceptionType={}",
                    claim.id(), exception.getClass().getSimpleName());
            return false;
        }
    }

    private void sendToCurrentTarget(JdbcPushDeliveryQueue.Claim claim, Instant now) {
        Optional<JdbcPushDeliveryQueue.Target> target = queue.target(claim, now);
        if (target.isEmpty()) {
            queue.cancel(claim, now);
            return;
        }
        if (claim.eventType() == PushEventType.FOLLOW_CREATED) {
            Instant dispatchAt = clock.instant();
            if (!dispatchAt.isBefore(claim.expiresAt())) {
                queue.expireClaimed(claim, dispatchAt);
                return;
            }
            if (!dispatchAt.isBefore(claim.lockedUntil())) {
                return;
            }
        }
        send(claim, target.orElseThrow());
    }

    private void send(JdbcPushDeliveryQueue.Claim claim, JdbcPushDeliveryQueue.Target target) {
        String nickname;
        try {
            nickname = nickname(target.content());
        } catch (RuntimeException exception) {
            // 조회 오류는 일시적일 수 있으므로 알림 종류와 관계없이 다시 시도한다.
            log.warn("푸시 닉네임을 읽지 못했습니다. jobId={} exceptionType={}",
                    claim.id(), exception.getClass().getSimpleName());
            retry(claim, "NICKNAME_LOOKUP_FAILED", null);
            return;
        }
        if (target.content() instanceof CommentContent && nickname == null) {
            // 댓글 작성자는 닉네임이 있어야 댓글을 달 수 있으므로 비어 있으면 일시적인 상태로 보고 다시 시도한다.
            retry(claim, "NICKNAME_UNAVAILABLE", null);
            return;
        }
        if (target.content() instanceof LikeDigestContent like && nickname == null && like.likeCount() <= 1) {
            // 유일한 좋아요를 누른 사람을 밝힐 수 없으면 알림을 보내지 않는다.
            queue.cancel(claim, clock.instant());
            return;
        }
        PushMessage message = PushMessageComposer.compose(claim.eventType(), claim.eventId(), claim.feedId(),
                target.content(), nickname);
        try {
            sender.send(target.fid(), message);
        } catch (PushSender.DeadlineExceededException exception) {
            queue.expireClaimed(claim, clock.instant());
            return;
        } catch (FirebaseMessagingException exception) {
            handleError(claim, target, exception);
            return;
        } catch (RuntimeException exception) {
            log.warn("푸시 전송 중 예외가 발생했습니다. jobId={} exceptionType={}",
                    claim.id(), exception.getClass().getSimpleName());
            retry(claim, "SEND_EXCEPTION", null);
            return;
        }
        queue.sent(claim, clock.instant());
    }

    private void handleError(JdbcPushDeliveryQueue.Claim claim, JdbcPushDeliveryQueue.Target target,
                             FirebaseMessagingException exception) {
        MessagingErrorCode code = exception.getMessagingErrorCode();
        if (code == MessagingErrorCode.UNREGISTERED) {
            handleUnregistered(claim, target);
            return;
        }
        String name = retryPolicy.errorName(exception);
        if (retryPolicy.retryable(exception)) {
            retry(claim, name, exception);
            return;
        }
        queue.fail(claim, name, clock.instant());
        log.warn("푸시 발송을 종료했습니다. jobId={} errorCode={}", claim.id(), name);
    }

    private void handleUnregistered(JdbcPushDeliveryQueue.Claim claim, JdbcPushDeliveryQueue.Target target) {
        Instant now = clock.instant();
        if (queue.revokeUnregistered(claim, target, now)) {
            return;
        }
        if (queue.target(claim, now).isEmpty()) {
            queue.cancel(claim, now);
            return;
        }
        retry(claim, "UNREGISTERED_OLD_FID", null);
    }

    private void retry(JdbcPushDeliveryQueue.Claim claim, String code, FirebaseMessagingException exception) {
        Instant now = clock.instant();
        Instant next = retryPolicy.nextRetry(claim.attemptCount(), exception, now);
        if (!next.isBefore(claim.expiresAt())) {
            queue.expireClaimed(claim, now);
            return;
        }
        queue.retry(claim, next, code, now);
    }

    // 닉네임은 저장하지 않고 발송할 때마다 다시 읽는다. 프로필 이미지 주소는 만들지 않는다.
    // 쓸 수 있는 닉네임이 없으면 null을 돌려주고, 보낼지는 알림 종류에 따라 send가 정한다. 조회 예외는 그대로 던진다.
    private @Nullable String nickname(JdbcPushDeliveryQueue.Content content) {
        UUID actorId = switch (content) {
            case CommentContent comment -> comment.actorUserId();
            case LikeDigestContent like -> like.nicknameUsable() ? like.latestActorUserId() : null;
            default -> null;
        };
        if (actorId == null) {
            return null;
        }
        return nicknames.findNickname(actorId).filter(value -> !value.isBlank()).orElse(null);
    }
}
