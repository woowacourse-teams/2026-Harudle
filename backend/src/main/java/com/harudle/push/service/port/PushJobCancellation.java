package com.harudle.push.service.port;

import java.time.Instant;
import java.util.UUID;

/**
 * 기기 등록 해제와 세션 종료에 따른 미발송 작업 취소를 한곳에서 처리한다.
 * 호출자는 세션 또는 기기 등록 행(잠금 3단계)을 먼저 잠근다. 구현은 취소될 작업이 속한 OPEN 좋아요 묶음(4단계),
 * 작업(5단계)을 각각 id 순으로 잠그고, 남은 미발송 작업이 없는 묶음을 SKIPPED로 닫는다.
 */
public interface PushJobCancellation {

    int cancelByRegistration(UUID registrationId, Instant now);

    int cancelBySession(UUID sessionId, Instant now);
}
