package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 기본 하의 종류다. */
public enum BottomType implements AppearanceOption {

    JEANS("청바지", "jeans"),
    SLACKS("슬랙스", "slacks"),
    SWEATPANTS("트레이닝 바지", "sweatpants"),
    WIDE_PANTS("와이드 팬츠", "wide-leg pants"),
    SHORTS("반바지", "shorts"),
    SKIRT("짧은 치마", "short skirt"),
    LONG_SKIRT("긴 치마", "long skirt");

    private final String label;
    private final String phrase;

    BottomType(String label, String phrase) {
        this.label = label;
        this.phrase = phrase;
    }

    @Override
    public String label() {
        return label;
    }

    @Override
    public String phrase() {
        return phrase;
    }
}
