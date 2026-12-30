package com.harudle.event.santavillage.domain.exception;

public final class SantaVillageFullException extends RuntimeException {
    public SantaVillageFullException() {
        super("마을에 편지가 가득 찼습니다.");
    }
}
