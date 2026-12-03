package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FakePushSenderTest {

    private final PushMessage message = PushMessageComposer.feedPublished(UUID.randomUUID(), UUID.randomUUID());

    @Test
    @DisplayName("FCM을 호출하지 않고 최소 지연 이상 기다린 뒤 발송 ID를 돌려준다")
    void waitsAndReturnsMessageId() {
        FakePushSender sender = new FakePushSender(Duration.ofMillis(50), Duration.ofMillis(80));

        long started = System.nanoTime();
        String messageId = sender.send("FID-1", message);
        Duration elapsed = Duration.ofNanos(System.nanoTime() - started);

        assertThat(messageId).startsWith("fake-");
        assertThat(elapsed).isGreaterThanOrEqualTo(Duration.ofMillis(50));
    }

    @Test
    @DisplayName("대기 중 인터럽트되면 인터럽트 상태를 남기고 예외로 알린다")
    void keepsInterruptFlag() {
        FakePushSender sender = new FakePushSender(Duration.ofSeconds(5), Duration.ofSeconds(5));
        Thread.currentThread().interrupt();
        try {
            assertThatThrownBy(() -> sender.send("FID-1", message)).isInstanceOf(IllegalStateException.class);
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally {
            Thread.interrupted();
        }
    }
}
