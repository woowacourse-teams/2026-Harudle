package com.harudle.common.persistence;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "harudle.database")
public record DatabaseLockProperties(Duration interactionLockTimeout) {
    /** PostgreSQL 기본 deadlock_timeout(1초)보다 길어야 교착 상태가 잠금 시간 초과보다 먼저 감지돼 재시도된다. */
    static final Duration DEFAULT_INTERACTION_LOCK_TIMEOUT = Duration.ofSeconds(2);

    public DatabaseLockProperties {
        if (interactionLockTimeout == null) {
            interactionLockTimeout = DEFAULT_INTERACTION_LOCK_TIMEOUT;
        }
        long milliseconds = interactionLockTimeout.toMillis();
        if (milliseconds < 1 || milliseconds > Integer.MAX_VALUE) {
            throw new IllegalArgumentException("접촉 요청의 잠금 대기 제한은 1~2147483647밀리초여야 합니다.");
        }
    }
}
