package com.harudle.character.domain.exception;

import java.io.Serial;

public final class InvalidCharacterException extends IllegalArgumentException {

    @Serial
    private static final long serialVersionUID = 1L;

    private final String field;

    public InvalidCharacterException(String field, String message) {
        super(message);
        this.field = field;
    }

    public String getField() {
        return field;
    }
}
