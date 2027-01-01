package com.harudle.dailytopic.service.exception;

public class DailyTopicAlreadyRegisteredException extends RuntimeException {

    public DailyTopicAlreadyRegisteredException() {
        super("같은 날짜에 다른 주제가 이미 등록되어 있습니다.");
    }
}
