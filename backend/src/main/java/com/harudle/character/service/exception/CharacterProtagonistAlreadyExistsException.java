package com.harudle.character.service.exception;

import java.io.Serial;

public final class CharacterProtagonistAlreadyExistsException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterProtagonistAlreadyExistsException() {
        super("주인공 캐릭터는 한 명만 등록할 수 있습니다.");
    }

    public CharacterProtagonistAlreadyExistsException(Throwable cause) {
        super("주인공 캐릭터는 한 명만 등록할 수 있습니다.", cause);
    }
}
