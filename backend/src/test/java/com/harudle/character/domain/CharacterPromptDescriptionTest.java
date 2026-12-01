package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.character.domain.appearance.Accessory;
import com.harudle.character.domain.appearance.BottomType;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.Eyewear;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.Headwear;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import com.harudle.character.domain.appearance.TopType;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CharacterPromptDescriptionTest {

    private static final UUID USER_ID = UUID.randomUUID();

    @Test
    @DisplayName("사람 캐릭터의 외형, 머리와 기본 의상을 표현 사전의 영어 문장으로 만든다")
    void describeHuman() {
        CharacterAppearance appearance = new CharacterAppearance(
                HairStyle.BOB_BANGS, HairColor.DARK_BROWN, Eyewear.ROUND_GLASSES, Headwear.BERET,
                new CharacterAppearance.Top(TopType.HOODIE, ClothingColor.MUSTARD),
                new CharacterAppearance.Bottom(BottomType.JEANS, ClothingColor.LIGHT_BLUE),
                List.of(Accessory.BACKPACK), null
        );

        CharacterPromptDescription description = CharacterPromptDescription.from(
                new UserCharacter(USER_ID, CharacterRole.PROTAGONIST, "지우", List.of(), appearance, null));

        assertThat(description.appearance())
                .isEqualTo("human-form; round black-rimmed glasses; small beret; backpack worn on both shoulders");
        assertThat(description.hair())
                .isEqualTo("chin-length straight bob haircut with blunt bangs, dark brown hair");
        assertThat(description.defaultOutfit()).isEqualTo("mustard yellow hoodie, light blue jeans");
    }

    @Test
    @DisplayName("고르지 않은 사람 항목은 비우고 머리가 없으면 기본 참조 머리를 쓰도록 null로 둔다")
    void describeMinimalHuman() {
        CharacterAppearance appearance = new CharacterAppearance(null, null, null, null,
                new CharacterAppearance.Top(TopType.T_SHIRT, null), null, List.of(), null);

        CharacterPromptDescription description = CharacterPromptDescription.from(
                new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), appearance, null));

        assertThat(description.appearance()).isEqualTo("human-form");
        assertThat(description.hair()).isNull();
        assertThat(description.defaultOutfit()).isEqualTo("short-sleeve T-shirt");
    }

    @Test
    @DisplayName("민머리는 머리색을 붙이지 않는다")
    void describeBald() {
        CharacterAppearance appearance = new CharacterAppearance(HairStyle.BALD, HairColor.BLACK, null, null,
                null, null, List.of(), null);

        CharacterPromptDescription description = CharacterPromptDescription.from(
                new UserCharacter(USER_ID, CharacterRole.FAMILY, "아빠", List.of(), appearance, null));

        assertThat(description.hair()).isEqualTo("bald head with no hair");
    }

    @Test
    @DisplayName("반려동물은 사람이 아님을 밝히고 종, 색과 목줄만 적는다")
    void describePet() {
        CharacterAppearance appearance = CharacterAppearance.pet(PetSpecies.MALTESE, PetColor.WHITE,
                ClothingColor.PINK);

        CharacterPromptDescription description = CharacterPromptDescription.from(
                new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), appearance, null));

        assertThat(description.appearance()).isEqualTo(
                "nonhuman: white small Maltese dog with a round fluffy head and floppy ears; pink collar");
        assertThat(description.hair()).isNull();
        assertThat(description.defaultOutfit()).isNull();
    }

    @Test
    @DisplayName("추가 특징은 변환된 영어 문장만 외형 끝에 붙이고 한국어 원문은 넣지 않는다")
    void appendTranslatedExtraDescriptionOnly() {
        CharacterAppearance appearance = new CharacterAppearance(null, null, null, null, null, null, List.of(),
                null);
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), appearance,
                "별 귀걸이");

        assertThat(CharacterPromptDescription.from(character).appearance()).isEqualTo("human-form");

        character.applyExtraDescriptionTranslation("별 귀걸이", new ExtraDescriptionTranslation(true, "small star-shaped earrings", null));

        assertThat(CharacterPromptDescription.from(character).appearance())
                .isEqualTo("human-form; small star-shaped earrings");
    }
}
