package com.harudle.push.infrastructure;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 푸시 발송 워커 설정이다. {@code count}는 동시에 작업을 처리하는 워커 수이며 스케줄러 스레드 수도 같은 값을 쓴다.
 */
@ConfigurationProperties(prefix = "harudle.push.worker")
public record PushWorkerProperties(Integer count) {

    static final int DEFAULT_COUNT = 4;

    public PushWorkerProperties {
        if (count == null) {
            count = DEFAULT_COUNT;
        }
        if (count < 1) {
            throw new IllegalArgumentException("푸시 워커 수는 1 이상이어야 합니다.");
        }
    }
}
