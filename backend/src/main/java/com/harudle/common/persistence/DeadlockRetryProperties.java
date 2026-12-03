package com.harudle.common.persistence;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 교착 상태로 중단된 트랜잭션을 처음부터 다시 실행하는 횟수와 시도 사이 대기 범위다. */
@ConfigurationProperties(prefix = "harudle.database.deadlock-retry")
public record DeadlockRetryProperties(Integer attempts, Duration backoffMin, Duration backoffMax) {
    public DeadlockRetryProperties {
        if (attempts == null) {
            attempts = 3;
        }
        if (backoffMin == null) {
            backoffMin = Duration.ofMillis(10);
        }
        if (backoffMax == null) {
            backoffMax = Duration.ofMillis(50);
        }
        if (attempts < 1 || attempts > 10) {
            throw new IllegalArgumentException("교착 상태 재시도 횟수는 1~10이어야 합니다.");
        }
        if (backoffMin.isNegative() || backoffMax.compareTo(backoffMin) < 0
                || backoffMax.compareTo(Duration.ofSeconds(1)) > 0) {
            throw new IllegalArgumentException("교착 상태 재시도 대기는 0 이상, 최소 이상, 1초 이하여야 합니다.");
        }
    }

    public static DeadlockRetryProperties defaults() {
        return new DeadlockRetryProperties(null, null, null);
    }
}
