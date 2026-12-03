package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PushSenderPropertiesTest {

    @Test
    @DisplayName("값이 없으면 FCM으로 보내고 가짜 지연은 prod 측정값 범위를 쓴다")
    void defaults() {
        PushSenderProperties properties = new PushSenderProperties(null, null, null);

        assertThat(properties.mode()).isEqualTo(PushSenderProperties.Mode.FCM);
        assertThat(properties.fakeLatencyMin()).isEqualTo(Duration.ofMillis(400));
        assertThat(properties.fakeLatencyMax()).isEqualTo(Duration.ofMillis(600));
    }

    @Test
    @DisplayName("최소 지연이 음수이거나 최대 지연이 최소보다 작으면 거절한다")
    void rejectsInvalidLatency() {
        assertThatThrownBy(() -> new PushSenderProperties(PushSenderProperties.Mode.FAKE,
                Duration.ofMillis(-1), Duration.ofMillis(10))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PushSenderProperties(PushSenderProperties.Mode.FAKE,
                Duration.ofMillis(600), Duration.ofMillis(400))).isInstanceOf(IllegalArgumentException.class);
    }
}
