package com.harudle.character.domain.appearance;

/** 반려동물 캐릭터의 털이나 몸 색이다. */
public enum PetColor implements AppearanceOption {

    WHITE("흰색", "white"),
    CREAM("크림색", "cream"),
    BROWN("갈색", "brown"),
    GOLDEN("황금색", "golden"),
    BLACK("검정", "black"),
    GRAY("회색", "gray"),
    ORANGE("주황 치즈색", "orange"),
    BLACK_AND_WHITE("흑백 얼룩", "black-and-white patched"),
    TABBY("고등어 줄무늬", "gray tabby striped"),
    CALICO("삼색", "calico");

    private final String label;
    private final String phrase;

    PetColor(String label, String phrase) {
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
