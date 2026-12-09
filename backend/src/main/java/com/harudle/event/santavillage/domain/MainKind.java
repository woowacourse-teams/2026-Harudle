package com.harudle.event.santavillage.domain;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum MainKind {
    TREE, SNOWMAN, MAILBOX, TEDDY, SANTA;

    @JsonValue
    public String wireName() {
        return name().toLowerCase(Locale.ROOT);
    }
}
