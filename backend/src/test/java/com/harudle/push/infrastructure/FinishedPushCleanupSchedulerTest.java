package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FinishedPushCleanupSchedulerTest {

    private static final Instant NOW = Instant.parse("2026-12-03T20:00:00Z");

    private final FinishedPushCleanup cleanup = mock(FinishedPushCleanup.class);
    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);

    @Test
    @DisplayName("현재 시각에서 보관 기간을 뺀 기준 시각으로 한 번 정리한다")
    void cleansUpBeforeRetention() {
        Instant cutoff = NOW.minus(Duration.ofDays(7));
        when(cleanup.deleteFinishedBefore(cutoff)).thenReturn(new FinishedPushCleanup.Result(3, 1));

        new FinishedPushCleanupScheduler(cleanup, clock, Duration.ofDays(7)).cleanupFinished();

        verify(cleanup).deleteFinishedBefore(cutoff);
        verifyNoMoreInteractions(cleanup);
    }

    @Test
    @DisplayName("정리가 실패하면 예외를 다시 던지고 즉시 재시도하지 않는다")
    void propagatesFailure() {
        RuntimeException failure = new IllegalStateException("정리 실패");
        Instant cutoff = NOW.minus(Duration.ofDays(7));
        when(cleanup.deleteFinishedBefore(cutoff)).thenThrow(failure);
        FinishedPushCleanupScheduler scheduler = new FinishedPushCleanupScheduler(cleanup, clock, Duration.ofDays(7));

        assertThatThrownBy(scheduler::cleanupFinished).isSameAs(failure);
        verify(cleanup).deleteFinishedBefore(cutoff);
        verifyNoMoreInteractions(cleanup);
    }

    @Test
    @DisplayName("보관 기간이 0 이하이면 시작하지 않는다")
    void rejectsNonPositiveRetention() {
        assertThatThrownBy(() -> new FinishedPushCleanupScheduler(cleanup, clock, Duration.ZERO))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
