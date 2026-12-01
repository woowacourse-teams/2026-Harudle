package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 안경이다. */
public enum Eyewear implements AppearanceOption {

    ROUND_GLASSES("동그란 안경", "round black-rimmed glasses"),
    SQUARE_GLASSES("네모난 안경", "square black-rimmed glasses"),
    THIN_GLASSES("얇은 테 안경", "thin wire-rimmed glasses"),
    SUNGLASSES("선글라스", "dark sunglasses");

    private final String label;
    private final String phrase;

    Eyewear(String label, String phrase) {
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
