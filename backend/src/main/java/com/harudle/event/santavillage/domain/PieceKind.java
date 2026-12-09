package com.harudle.event.santavillage.domain;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum PieceKind {
    CABIN, COTTAGE, WORKSHOP, GINGERHOUSE,
    TREE, FIR, SNOWMAN, LAMP, GIFTS, REINDEER, SANTA, SLEIGH,
    FENCE, SIGN, DRIFT, TEDDY, GINGERBREAD, HORSE, WELL, GLOBE,
    CAKE, CHIMNEY, CANDYCANE, COCOA, CAT, DOG, PENGUIN, LOLLIPOP;

    @JsonValue
    public String wireName() {
        return name().toLowerCase(Locale.ROOT);
    }
}
