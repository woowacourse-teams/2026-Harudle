package com.harudle.push.infrastructure;

import com.google.firebase.messaging.FirebaseMessagingException;

/**
 * 기기 하나에 푸시 메시지 하나를 보낸다. 반환값은 발송 ID다.
 * 실패 분류와 재시도는 워커가 {@link FirebaseMessagingException}을 기준으로 정한다.
 */
interface PushSender {

    String send(String fid, PushMessage message) throws FirebaseMessagingException;

    /** 외부 발송을 시작하기 전에 작업 기한이 끝났다. */
    final class DeadlineExceededException extends RuntimeException {
    }
}
