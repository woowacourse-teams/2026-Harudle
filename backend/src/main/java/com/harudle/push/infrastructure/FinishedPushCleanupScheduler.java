package com.harudle.push.infrastructure;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 매일 한 번, 끝난 지 보관 기간이 지난 푸시 작업과 좋아요 묶음을 지운다. FCM 사용 여부와 관계없이 돈다. */
@Component
public class FinishedPushCleanupScheduler {

    private static final Logger log = LoggerFactory.getLogger(FinishedPushCleanupScheduler.class);

    private final FinishedPushCleanup cleanup;
    private final Clock clock;
    private final Duration retention;

    public FinishedPushCleanupScheduler(
            FinishedPushCleanup cleanup,
            @Qualifier("serviceClock") Clock clock,
            @Value("${harudle.push.cleanup.retention:7d}") Duration retention
    ) {
        if (retention == null || retention.isZero() || retention.isNegative()) {
            throw new IllegalArgumentException("푸시 정리 보관 기간은 0보다 커야 합니다.");
        }
        this.cleanup = cleanup;
        this.clock = clock;
        this.retention = retention;
    }

    @Scheduled(
            cron = "${harudle.push.cleanup.cron:0 0 5 * * *}",
            zone = "${harudle.push.cleanup.zone:Asia/Seoul}",
            scheduler = "finishedPushCleanupTaskScheduler"
    )
    public void cleanupFinished() {
        Instant cutoff = clock.instant().minus(retention);
        long startedAt = System.nanoTime();
        try {
            FinishedPushCleanup.Result result = cleanup.deleteFinishedBefore(cutoff);
            log.info("event=push_cleanup_run cutoff={} deletedJobs={} deletedDigests={} durationMs={}",
                    cutoff, result.deletedJobs(), result.deletedDigests(), elapsedMillis(startedAt));
        } catch (RuntimeException exception) {
            log.error("event=push_cleanup_failed cutoff={} durationMs={} exceptionType={}",
                    cutoff, elapsedMillis(startedAt), exception.getClass().getSimpleName());
            throw exception;
        }
    }

    private long elapsedMillis(long startedAt) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
    }
}
