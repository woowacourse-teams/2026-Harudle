package com.harudle.event.santavillage.domain.exception;

public final class SantaVillageSceneryFullException extends RuntimeException {
    public SantaVillageSceneryFullException() {
        super("옮긴 처음 조각은 32개 이하여야 합니다.");
    }
}
