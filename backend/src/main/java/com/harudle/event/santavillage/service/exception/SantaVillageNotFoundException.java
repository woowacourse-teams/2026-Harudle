package com.harudle.event.santavillage.service.exception;

public final class SantaVillageNotFoundException extends RuntimeException {
    public SantaVillageNotFoundException() {
        super("마을을 찾을 수 없습니다.");
    }
}
