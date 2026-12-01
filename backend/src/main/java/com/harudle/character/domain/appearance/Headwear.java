package com.harudle.character.domain.appearance;

/** 사람 캐릭터의 머리 소품이다. */
public enum Headwear implements AppearanceOption {

    BASEBALL_CAP("야구 모자", "baseball cap"),
    BEANIE("비니", "knit beanie"),
    BERET("베레모", "small beret"),
    BUCKET_HAT("버킷햇", "bucket hat"),
    HEADBAND("머리띠", "headband"),
    HAIR_RIBBON("리본 머리끈", "hair ribbon"),
    HAIRPIN("머리핀", "small hairpin");

    private final String label;
    private final String phrase;

    Headwear(String label, String phrase) {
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
