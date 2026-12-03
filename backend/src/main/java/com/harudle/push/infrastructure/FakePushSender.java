package com.harudle.push.infrastructure;

import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * dev 부하 테스트 전용 발송기다. FCM을 호출하지 않고 정한 범위에서 무작위로 기다린 뒤 성공으로 처리한다.
 * 워커 수에 따른 서버 자원과 DB 연결 사용을 재려는 용도이며, FCM 오류와 전송량 제한은 흉내 내지 않는다.
 */
class FakePushSender implements PushSender {

    private final Duration latencyMin;
    private final Duration latencyMax;

    FakePushSender(Duration latencyMin, Duration latencyMax) {
        this.latencyMin = latencyMin;
        this.latencyMax = latencyMax;
    }

    @Override
    public String send(String fid, PushMessage message) {
        try {
            Thread.sleep(latency());
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            // 워커는 런타임 예외를 결과를 모르는 전송으로 보고 다시 예약한다.
            throw new IllegalStateException("가짜 발송 대기가 중단되었습니다.", exception);
        }
        return "fake-" + UUID.randomUUID();
    }

    private Duration latency() {
        long min = latencyMin.toNanos();
        long max = latencyMax.toNanos();
        return Duration.ofNanos(min == max ? min : ThreadLocalRandom.current().nextLong(min, max + 1));
    }
}
