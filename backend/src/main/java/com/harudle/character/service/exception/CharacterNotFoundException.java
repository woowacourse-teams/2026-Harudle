package com.harudle.character.service.exception;

import java.io.Serial;

public final class CharacterNotFoundException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterNotFoundException() {
        super("캐릭터를 찾을 수 없습니다.");
    }

    public CharacterNotFoundException(Throwable cause) {
        super("캐릭터를 찾을 수 없습니다.", cause);
    }
}
