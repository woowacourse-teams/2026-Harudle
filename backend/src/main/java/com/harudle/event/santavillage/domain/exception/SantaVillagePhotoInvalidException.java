package com.harudle.event.santavillage.domain.exception;

public final class SantaVillagePhotoInvalidException extends RuntimeException {
    public SantaVillagePhotoInvalidException() {
        super("8MiB 이하의 JPEG 사진이 필요합니다.");
    }
}
