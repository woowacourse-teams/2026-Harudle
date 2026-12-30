package com.harudle.character.service.exception;

import java.io.Serial;

public final class CharacterLimitExceededException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterLimitExceededException() {
        super("등록할 수 있는 캐릭터 수를 초과했습니다.");
    }

    public CharacterLimitExceededException(Throwable cause) {
        super("등록할 수 있는 캐릭터 수를 초과했습니다.", cause);
    }
}
