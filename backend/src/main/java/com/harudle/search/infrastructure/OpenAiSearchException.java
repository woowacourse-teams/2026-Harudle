package com.harudle.search.infrastructure;

public class OpenAiSearchException extends RuntimeException {

    private final String code;

    public OpenAiSearchException(String code) {
        super(code);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
