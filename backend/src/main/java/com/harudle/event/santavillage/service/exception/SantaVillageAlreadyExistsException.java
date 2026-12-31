package com.harudle.event.santavillage.service.exception;

public final class SantaVillageAlreadyExistsException extends RuntimeException {
    public SantaVillageAlreadyExistsException() {
        super("이미 만든 마을이 있습니다.");
    }
}
