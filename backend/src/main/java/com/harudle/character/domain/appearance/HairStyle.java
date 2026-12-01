package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 머리 모양이다. 화풍의 기본 참조 머리를 대신한다. */
public enum HairStyle implements AppearanceOption {

    BUZZ_CUT("아주 짧은 삭발", "very short buzz-cut hair"),
    SHORT_CROP("짧은 커트", "short cropped hair"),
    SHORT_TOUSLED("짧고 덥수룩한 머리", "short tousled hair"),
    SIDE_PART("옆 가르마 짧은 머리", "short side-parted hair"),
    CURLY_SHORT("짧은 곱슬머리", "short curly hair"),
    BOB("단발", "chin-length straight bob haircut"),
    BOB_BANGS("앞머리 있는 단발", "chin-length straight bob haircut with blunt bangs"),
    SHOULDER_STRAIGHT("어깨 길이 생머리", "shoulder-length straight hair"),
    LONG_STRAIGHT("긴 생머리", "long straight hair"),
    LONG_WAVY("긴 웨이브 머리", "long wavy hair"),
    HIGH_PONYTAIL("높은 포니테일", "long high ponytail"),
    LOW_PONYTAIL("낮게 묶은 머리", "low ponytail"),
    TWIN_TAILS("양갈래 머리", "twin tails"),
    BUN("올림머리", "hair tied up in a round bun"),
    BALD("민머리", "bald head with no hair");

    private final String label;
    private final String phrase;

    HairStyle(String label, String phrase) {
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
