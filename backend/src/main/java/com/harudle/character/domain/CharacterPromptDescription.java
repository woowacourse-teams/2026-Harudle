package com.harudle.character.domain;

/**
 * 캐릭터 외형을 이미지 프롬프트에 넣을 영어 문장으로 만든 결과다.
 *
 * <p>저장 시 변환해 둔 영어 문장만 쓰며 사용자가 쓴 한국어 원문은 프롬프트에 넣지 않는다. 외형 설명이 없거나
 * 아직 변환하지 못했거나 반영할 수 없으면 기본 모습으로 그린다.
 *
 * @param appearance 머리와 기본 의상을 뺀 외형. 사람은 {@code human-form}, 반려동물은 {@code nonhuman:}으로 시작한다.
 * @param hair 머리 모양과 머리색. 없으면 null이며 화풍의 기본 참조 머리를 쓴다.
 * @param defaultOutfit 평소 입는 옷. 없으면 null이다.
 */
public record CharacterPromptDescription(String appearance, String hair, String defaultOutfit) {

    private static final String HUMAN_FORM = "human-form";
    private static final String NONHUMAN = "nonhuman: ";
    private static final String DEFAULT_PET = "small pet animal";

    public static CharacterPromptDescription from(UserCharacter character) {
        boolean applied = character.getAppearanceStatus() == AppearanceStatus.APPLIED;
        if (character.getRole().pet()) {
            String pet = applied ? character.getPromptAppearance() : DEFAULT_PET;
            return new CharacterPromptDescription(NONHUMAN + pet, null, null);
        }
        if (!applied) {
            return new CharacterPromptDescription(HUMAN_FORM, null, null);
        }
        String extra = character.getPromptAppearance();
        return new CharacterPromptDescription(
                extra == null ? HUMAN_FORM : HUMAN_FORM + "; " + extra,
                character.getPromptHair(),
                character.getPromptOutfit()
        );
    }
}
