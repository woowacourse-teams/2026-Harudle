package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 머리색이다. */
public enum HairColor implements AppearanceOption {

    BLACK("검은색", "black hair"),
    DARK_BROWN("짙은 갈색", "dark brown hair"),
    LIGHT_BROWN("밝은 갈색", "light brown hair"),
    BLONDE("금발", "blonde hair"),
    GRAY("회색", "gray hair"),
    WHITE("흰색", "white hair"),
    RED("빨간색", "red hair"),
    PINK("분홍색", "pink hair"),
    BLUE("파란색", "blue hair"),
    PURPLE("보라색", "purple hair");

    private final String label;
    private final String phrase;

    HairColor(String label, String phrase) {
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
