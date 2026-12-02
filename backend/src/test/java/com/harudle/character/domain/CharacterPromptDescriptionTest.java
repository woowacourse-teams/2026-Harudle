package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CharacterPromptDescriptionTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final String APPEARANCE = "짙은 갈색 단발에 동그란 안경, 겨자색 후드티와 청바지";

    @Test
    @DisplayName("사람 캐릭터는 변환된 외형, 머리와 기본 의상을 쓰고 한국어 원문은 넣지 않는다")
    void describeHuman() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.PROTAGONIST, "지우", List.of(),
                APPEARANCE);
        character.applyAppearanceTranslation(APPEARANCE, false, new AppearanceTranslation(true, "round glasses",
                "chin-length bob, dark brown hair", "mustard hoodie, blue jeans", null));

        CharacterPromptDescription description = CharacterPromptDescription.from(character);

        assertThat(description).isEqualTo(new CharacterPromptDescription("human-form; round glasses",
                "chin-length bob, dark brown hair", "mustard hoodie, blue jeans"));
    }

    @Test
    @DisplayName("소품이 없으면 사람 표시만 남기고 머리가 없으면 기본 참조 머리를 쓰도록 비운다")
    void describeHumanWithoutExtras() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), "흰 티셔츠");
        character.applyAppearanceTranslation("흰 티셔츠", false,
                new AppearanceTranslation(true, null, null, "white t-shirt", null));

        CharacterPromptDescription description = CharacterPromptDescription.from(character);

        assertThat(description).isEqualTo(new CharacterPromptDescription("human-form", null, "white t-shirt"));
    }

    @Test
    @DisplayName("설명이 없거나 변환 전이거나 반영할 수 없으면 기본 모습으로 그린다")
    void describeDefaultHuman() {
        UserCharacter none = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), null);
        UserCharacter pending = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), APPEARANCE);
        UserCharacter rejected = new UserCharacter(USER_ID, CharacterRole.FRIEND, "서연", List.of(), "아이유처럼");
        rejected.applyAppearanceTranslation("아이유처럼", false, AppearanceTranslation.rejected("실제 인물은 그릴 수 없어요."));

        CharacterPromptDescription expected = new CharacterPromptDescription("human-form", null, null);
        assertThat(CharacterPromptDescription.from(none)).isEqualTo(expected);
        assertThat(CharacterPromptDescription.from(pending)).isEqualTo(expected);
        assertThat(CharacterPromptDescription.from(rejected)).isEqualTo(expected);
    }

    @Test
    @DisplayName("반려동물은 사람이 아님을 밝히고, 변환 전에는 기본 반려동물로 그린다")
    void describePet() {
        UserCharacter pet = new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), "흰색 말티즈, 분홍 목줄");

        assertThat(CharacterPromptDescription.from(pet))
                .isEqualTo(new CharacterPromptDescription("nonhuman: small pet animal", null, null));

        pet.applyAppearanceTranslation("흰색 말티즈, 분홍 목줄", true,
                new AppearanceTranslation(true, "white maltese dog, pink collar", null, null, null));

        assertThat(CharacterPromptDescription.from(pet))
                .isEqualTo(new CharacterPromptDescription("nonhuman: white maltese dog, pink collar", null, null));
    }
}
