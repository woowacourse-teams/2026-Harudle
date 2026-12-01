package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 기본 상의 종류다. */
public enum TopType implements AppearanceOption {

    T_SHIRT("반팔 티셔츠", "short-sleeve T-shirt"),
    LONG_SLEEVE_T_SHIRT("긴팔 티셔츠", "long-sleeve T-shirt"),
    STRIPED_SHIRT("줄무늬 티셔츠", "horizontal striped long-sleeve shirt"),
    HOODIE("후드티", "hoodie"),
    SWEATSHIRT("맨투맨", "crew-neck sweatshirt"),
    KNIT_SWEATER("니트", "knit sweater"),
    COLLARED_SHIRT("셔츠", "button-up collared shirt"),
    BLOUSE("블라우스", "blouse"),
    CARDIGAN("가디건", "cardigan"),
    ZIP_UP_JACKET("집업 재킷", "zip-up jacket"),
    JACKET("재킷", "jacket"),
    COAT("코트", "long coat"),
    DRESS("원피스", "one-piece dress");

    private final String label;
    private final String phrase;

    TopType(String label, String phrase) {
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
