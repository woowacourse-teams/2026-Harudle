package com.harudle.character.service.exception;

import java.io.Serial;

public final class CharacterNameAlreadyUsedException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterNameAlreadyUsedException() {
        super("다른 캐릭터가 이미 사용 중인 이름이나 별칭입니다.");
    }

    public CharacterNameAlreadyUsedException(Throwable cause) {
        super("다른 캐릭터가 이미 사용 중인 이름이나 별칭입니다.", cause);
    }
}
