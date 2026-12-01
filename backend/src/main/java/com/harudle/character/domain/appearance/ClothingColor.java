package com.harudle.character.domain.appearance;

/** 의상과 소품의 색이다. */
public enum ClothingColor implements AppearanceOption {

    BLACK("검정", "black"),
    WHITE("흰색", "white"),
    GRAY("회색", "gray"),
    NAVY("남색", "navy"),
    BLUE("파랑", "blue"),
    LIGHT_BLUE("하늘색", "light blue"),
    GREEN("초록", "green"),
    FOREST_GREEN("짙은 초록", "forest green"),
    MINT("민트", "mint"),
    YELLOW("노랑", "yellow"),
    MUSTARD("겨자색", "mustard yellow"),
    ORANGE("주황", "orange"),
    RED("빨강", "red"),
    PINK("분홍", "pink"),
    PURPLE("보라", "purple"),
    BROWN("갈색", "brown"),
    BEIGE("베이지", "beige");

    private final String label;
    private final String phrase;

    ClothingColor(String label, String phrase) {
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
