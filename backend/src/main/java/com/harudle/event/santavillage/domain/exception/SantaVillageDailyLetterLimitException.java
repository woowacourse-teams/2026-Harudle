package com.harudle.event.santavillage.domain.exception;

public final class SantaVillageDailyLetterLimitException extends RuntimeException {
    public SantaVillageDailyLetterLimitException() {
        super("오늘 이 마을에 이미 편지를 보냈습니다.");
    }
}
