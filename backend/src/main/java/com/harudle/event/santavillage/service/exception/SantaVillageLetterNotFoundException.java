package com.harudle.event.santavillage.service.exception;

public final class SantaVillageLetterNotFoundException extends RuntimeException {
    public SantaVillageLetterNotFoundException() {
        super("이 마을의 편지가 아닙니다.");
    }
}
