package com.harudle.push.infrastructure;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 푸시 발송 방식이다. {@code FCM}이 기본이며, {@code FAKE}는 dev 부하 테스트에서 FCM 대신 정한 시간만 기다리고
 * 성공으로 처리한다. 가짜 지연은 prod 발송 기록에서 측정한 한 건 처리 시간(약 0.4~0.6초)을 기본값으로 쓴다.
 */
@ConfigurationProperties(prefix = "harudle.push.sender")
public record PushSenderProperties(Mode mode, Duration fakeLatencyMin, Duration fakeLatencyMax) {

    static final Duration DEFAULT_FAKE_LATENCY_MIN = Duration.ofMillis(400);
    static final Duration DEFAULT_FAKE_LATENCY_MAX = Duration.ofMillis(600);

    public PushSenderProperties {
        if (mode == null) {
            mode = Mode.FCM;
        }
        if (fakeLatencyMin == null) {
            fakeLatencyMin = DEFAULT_FAKE_LATENCY_MIN;
        }
        if (fakeLatencyMax == null) {
            fakeLatencyMax = DEFAULT_FAKE_LATENCY_MAX;
        }
        if (fakeLatencyMin.isNegative()) {
            throw new IllegalArgumentException("가짜 발송 최소 지연은 0 이상이어야 합니다.");
        }
        if (fakeLatencyMax.compareTo(fakeLatencyMin) < 0) {
            throw new IllegalArgumentException("가짜 발송 최대 지연은 최소 지연보다 작을 수 없습니다.");
        }
    }

    public enum Mode { FCM, FAKE }
}
