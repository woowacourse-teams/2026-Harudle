package com.harudle.character.domain;

/**
 * 추가 특징을 이미지 프롬프트용 영어로 바꾼 결과다.
 *
 * <p>영어 문장은 이미지 프롬프트에 그대로 들어가므로 한 줄, 200자 이하로 제한하고 프롬프트 구조를 바꾸는
 * 문자를 막는다. 안내 문구는 화면에 보여 줄 한국어 한 문장이다.
 *
 * @param applied 그림에 반영할 수 있는지 여부
 * @param english 반영할 영어 문장. 반영하지 않으면 null이다.
 * @param note 빠진 내용이나 거절 이유. 없으면 null이다.
 */
public record ExtraDescriptionTranslation(boolean applied, String english, String note) {

    public static final int MAX_ENGLISH_LENGTH = 200;
    public static final int MAX_NOTE_LENGTH = 200;
    private static final String FORBIDDEN_CHARACTERS = "<>|";

    public ExtraDescriptionTranslation {
        english = english == null || english.isBlank() ? null : english.strip();
        note = note == null || note.isBlank() ? null : note.strip();
        if (applied && english == null) {
            throw new IllegalArgumentException("반영할 추가 특징의 영어 문장이 비어 있습니다.");
        }
        if (!applied) {
            english = null;
        }
        if (english != null) {
            requireSafe(english, MAX_ENGLISH_LENGTH);
            if (english.chars().anyMatch(character -> FORBIDDEN_CHARACTERS.indexOf(character) >= 0)) {
                throw new IllegalArgumentException("추가 특징 영어 문장에 사용할 수 없는 문자가 있습니다.");
            }
        }
        if (note != null) {
            requireSafe(note, MAX_NOTE_LENGTH);
        }
    }

    private static void requireSafe(String text, int maxLength) {
        if (text.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("추가 특징 변환 결과는 한 줄이어야 합니다.");
        }
        if (text.codePointCount(0, text.length()) > maxLength) {
            throw new IllegalArgumentException("추가 특징 변환 결과가 너무 깁니다.");
        }
    }
}
