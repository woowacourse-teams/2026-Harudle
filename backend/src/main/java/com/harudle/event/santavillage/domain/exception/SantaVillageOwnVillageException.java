package com.harudle.event.santavillage.domain.exception;

public final class SantaVillageOwnVillageException extends RuntimeException {
    public SantaVillageOwnVillageException() {
        super("자기 마을에는 편지를 보낼 수 없습니다.");
    }
}
