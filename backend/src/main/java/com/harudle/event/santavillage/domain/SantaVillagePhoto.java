package com.harudle.event.santavillage.domain;

import com.harudle.event.santavillage.domain.exception.SantaVillagePhotoInvalidException;

/** 기기에서 만든 마을 사진. 8MiB 이하이고 JPEG 시작 바이트(FF D8 FF)로 시작하는 내용만 만들 수 있다. */
public final class SantaVillagePhoto {

    public static final int MAX_BYTES = 8 * 1024 * 1024;

    private final byte[] bytes;

    private SantaVillagePhoto(byte[] bytes) {
        this.bytes = bytes;
    }

    public static SantaVillagePhoto of(byte[] bytes) {
        if (bytes == null || bytes.length < 3 || bytes.length > MAX_BYTES
                || (bytes[0] & 0xFF) != 0xFF || (bytes[1] & 0xFF) != 0xD8 || (bytes[2] & 0xFF) != 0xFF) {
            throw new SantaVillagePhotoInvalidException();
        }
        return new SantaVillagePhoto(bytes.clone());
    }

    public byte[] bytes() {
        return bytes.clone();
    }

    public int size() {
        return bytes.length;
    }
}
