package com.harudle.event.santavillage.domain;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 편지가 모이는 곳. JSON에서는 소문자 이름을 쓴다. */
public enum MainKind {
    TREE, SNOWMAN, MAILBOX, TEDDY, SANTA;

    @JsonValue
    public String wireName() {
        return name().toLowerCase(Locale.ROOT);
    }
}
