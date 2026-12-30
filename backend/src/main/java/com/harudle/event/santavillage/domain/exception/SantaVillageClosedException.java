package com.harudle.event.santavillage.domain.exception;

public final class SantaVillageClosedException extends RuntimeException {
    public SantaVillageClosedException() {
        super("편지 마감 시각이 지났습니다.");
    }
}
