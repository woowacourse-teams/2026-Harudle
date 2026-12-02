package com.harudle.character.service.exception;

import java.io.Serial;

public final class CharacterVersionConflictException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    public CharacterVersionConflictException() {
        super("캐릭터가 다른 요청에서 먼저 수정되었습니다. 최신 정보를 불러온 뒤 다시 시도해 주세요.");
    }

    public CharacterVersionConflictException(Throwable cause) {
        super("캐릭터가 다른 요청에서 먼저 수정되었습니다. 최신 정보를 불러온 뒤 다시 시도해 주세요.", cause);
    }
}
