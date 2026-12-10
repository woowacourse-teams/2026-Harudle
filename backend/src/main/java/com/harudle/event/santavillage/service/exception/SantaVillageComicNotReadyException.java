package com.harudle.event.santavillage.service.exception;

public final class SantaVillageComicNotReadyException extends RuntimeException {
    public SantaVillageComicNotReadyException() {
        super("보낼 수 있는 네컷만화가 아닙니다.");
    }
}
