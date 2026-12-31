package com.harudle.dailytopic.service.exception;

public class DailyTopicRegistrationClosedException extends RuntimeException {

    public DailyTopicRegistrationClosedException() {
        super("해당 날짜의 추천 주제 등록이 마감되었습니다.");
    }
}
