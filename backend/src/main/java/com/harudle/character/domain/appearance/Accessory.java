package com.harudle.character.domain.appearance;

/** 사람 캐릭터가 항상 지니는 소품이다. */
public enum Accessory implements AppearanceOption {

    BACKPACK("백팩", "backpack worn on both shoulders"),
    CROSSBODY_BAG("크로스백", "small crossbody bag"),
    TOTE_BAG("에코백", "canvas tote bag"),
    SCARF("목도리", "scarf"),
    NECKTIE("넥타이", "necktie"),
    WATCH("손목시계", "wristwatch"),
    EARRINGS("귀걸이", "small earrings"),
    NECKLACE("목걸이", "simple necklace"),
    HEADPHONES("헤드폰", "over-ear headphones around the neck");

    private final String label;
    private final String phrase;

    Accessory(String label, String phrase) {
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
