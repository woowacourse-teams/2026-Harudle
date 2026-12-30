package com.harudle.event.santavillage.service.exception;

public final class SantaVillageBlockedException extends RuntimeException {
    public SantaVillageBlockedException() {
        super("차단 관계인 회원의 산타마을에는 편지를 보낼 수 없습니다.");
    }
}
