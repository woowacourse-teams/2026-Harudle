package com.harudle.character.domain.appearance;

/** 반려동물 캐릭터의 종이다. */
public enum PetSpecies implements AppearanceOption {

    DOG("강아지", "small dog"),
    MALTESE("말티즈", "small Maltese dog with a round fluffy head and floppy ears"),
    POODLE("푸들", "small poodle with curly fur"),
    SHIBA("시바견", "Shiba Inu dog with a curled tail"),
    WELSH_CORGI("웰시코기", "Welsh Corgi with short legs and large pointed ears"),
    RETRIEVER("리트리버", "golden retriever"),
    CAT("고양이", "cat"),
    RABBIT("토끼", "rabbit with long ears"),
    HAMSTER("햄스터", "round hamster"),
    BIRD("새", "small bird"),
    TURTLE("거북이", "small turtle");

    private final String label;
    private final String phrase;

    PetSpecies(String label, String phrase) {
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
