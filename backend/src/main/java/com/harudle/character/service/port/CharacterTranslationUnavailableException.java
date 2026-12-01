package com.harudle.character.service.port;

import java.io.Serial;

/** 추가 특징 변환을 지금 할 수 없다. 캐릭터 저장은 유지하고 변환 대기 상태로 남긴다. */
public final class CharacterTranslationUnavailableException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterTranslationUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
