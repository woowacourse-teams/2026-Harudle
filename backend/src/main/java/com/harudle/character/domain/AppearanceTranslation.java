package com.harudle.character.domain;

/**
 * 외형 설명을 이미지 프롬프트용 영어로 나눠 바꾼 결과다.
 *
 * <p>영어 문장은 이미지 프롬프트에 그대로 들어가므로 한 줄로 길이를 제한하고 프롬프트 구조를 바꾸는 문자를 막는다.
 * 반영할 수 있다고 했지만 모든 항목이 비어 있으면 반영하지 않는 결과로 바꾼다. 안내 문구는 화면에 보여 줄
 * 한국어 한 문장이다.
 *
 * @param applied 그림에 반영할 수 있는지 여부
 * @param appearance 머리와 기본 의상을 뺀 외형. 사람은 안경, 모자, 가방 같은 소품이고 반려동물은 종과 털 색,
 *                   무늬와 착용한 물건이다. 없으면 null이다.
 * @param hair 머리 모양과 머리색. 사람만 쓰며 없으면 null이다.
 * @param outfit 평소 입는 옷과 신발. 사람만 쓰며 없으면 null이다.
 * @param note 빠진 내용이나 반영하지 못한 이유. 없으면 null이다.
 */
public record AppearanceTranslation(boolean applied, String appearance, String hair, String outfit, String note) {

    public static final int MAX_APPEARANCE_LENGTH = 200;
    public static final int MAX_HAIR_LENGTH = 150;
    public static final int MAX_OUTFIT_LENGTH = 200;
    public static final int MAX_NOTE_LENGTH = 200;
    private static final String FORBIDDEN_CHARACTERS = "<>|";

    public AppearanceTranslation {
        appearance = blankToNull(appearance);
        hair = blankToNull(hair);
        outfit = blankToNull(outfit);
        note = blankToNull(note);
        if (applied && appearance == null && hair == null && outfit == null) {
            applied = false;
        }
        if (!applied) {
            appearance = null;
            hair = null;
            outfit = null;
        }
        requirePromptText(appearance, MAX_APPEARANCE_LENGTH);
        requirePromptText(hair, MAX_HAIR_LENGTH);
        requirePromptText(outfit, MAX_OUTFIT_LENGTH);
        if (note != null) {
            requireLine(note, MAX_NOTE_LENGTH);
        }
    }

    /** 그림에 반영하지 않는 결과다. */
    public static AppearanceTranslation rejected(String note) {
        return new AppearanceTranslation(false, null, null, null, note);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static void requirePromptText(String text, int maxLength) {
        if (text == null) {
            return;
        }
        requireLine(text, maxLength);
        if (text.chars().anyMatch(character -> FORBIDDEN_CHARACTERS.indexOf(character) >= 0)) {
            throw new IllegalArgumentException("외형 변환 결과에 사용할 수 없는 문자가 있습니다.");
        }
    }

    private static void requireLine(String text, int maxLength) {
        if (text.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("외형 변환 결과는 한 줄이어야 합니다.");
        }
        if (text.codePointCount(0, text.length()) > maxLength) {
            throw new IllegalArgumentException("외형 변환 결과가 너무 깁니다.");
        }
    }
}
