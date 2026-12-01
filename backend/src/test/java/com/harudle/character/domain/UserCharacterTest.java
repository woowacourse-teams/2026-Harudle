package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.character.domain.appearance.Accessory;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.Eyewear;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import com.harudle.character.domain.exception.InvalidCharacterException;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class UserCharacterTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final CharacterAppearance HUMAN = new CharacterAppearance(
            HairStyle.BOB_BANGS, HairColor.DARK_BROWN, Eyewear.ROUND_GLASSES, null, null, null, List.of(), null
    );

    @Test
    @DisplayName("이름과 별칭을 정규화하고 이름과 같은 별칭은 제외한다")
    void normalizeNameAndAliases() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, " 민지 ",
                List.of(" 민지야 ", "민지", "민지랑"), HUMAN, "  ");

        assertThat(character.getName()).isEqualTo("민지");
        assertThat(character.getAliases()).containsExactly("민지야", "민지랑");
        assertThat(character.getExtraDescription()).isNull();
        assertThat(character.namesForMatching()).containsExactly("민지", "민지야", "민지랑");
    }

    @ParameterizedTest
    @ValueSource(strings = {"민지<", "민지>", "민|지", "민지,지우"})
    @DisplayName("요청 프롬프트의 구분자로 쓰는 문자는 이름에 쓸 수 없다")
    void rejectForbiddenCharactersInName(String name) {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, name, List.of(), HUMAN, null))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("name"));
    }

    @Test
    @DisplayName("이름은 20자 이하이고 한 줄이어야 한다")
    void validateNameLengthAndLine() {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "가".repeat(21), List.of(),
                HUMAN, null))
                .hasMessageContaining("20자");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민\n지", List.of(), HUMAN, null))
                .hasMessageContaining("한 줄");
    }

    @Test
    @DisplayName("별칭은 최대 10개이며 중복될 수 없다")
    void validateAliases() {
        List<String> tooMany = IntStream.rangeClosed(1, 11).mapToObj(i -> "별칭" + i).toList();

        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", tooMany, HUMAN, null))
                .hasMessageContaining("최대 10개");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지",
                List.of("민지야", " 민지야"), HUMAN, null))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("aliases"));
    }

    @Test
    @DisplayName("추가 특징은 50자 이하이고 한 줄이어야 한다")
    void validateExtraDescription() {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN,
                "가".repeat(51)))
                .hasMessageContaining("50자");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN,
                "별\r귀걸이"))
                .hasMessageContaining("한 줄");
    }

    @Test
    @DisplayName("반려동물 정보는 반려동물 캐릭터에만, 사람 항목은 사람 캐릭터에만 고른다")
    void validateAppearanceByRole() {
        CharacterAppearance pet = CharacterAppearance.pet(PetSpecies.MALTESE, PetColor.WHITE, ClothingColor.PINK);

        assertThat(new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), pet, null).getAppearance())
                .isEqualTo(pet);
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "콩이", List.of(), pet, null))
                .hasMessageContaining("반려동물 캐릭터에만");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), HUMAN, null))
                .hasMessageContaining("종과 색이 필수");
        CharacterAppearance petWithAccessory = new CharacterAppearance(null, null, null, null, null, null,
                List.of(Accessory.SCARF), new CharacterAppearance.Pet(PetSpecies.CAT, PetColor.TABBY, null));
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.PET, "나비", List.of(),
                petWithAccessory, null))
                .hasMessageContaining("고를 수 없습니다");
    }

    @Test
    @DisplayName("추가 특징 원문이 바뀌면 이전 변환 결과를 지운다")
    void resetTranslationWhenExtraDescriptionChanges() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN,
                "별 귀걸이");
        character.applyExtraDescriptionTranslation("별 귀걸이", new ExtraDescriptionTranslation(true, "small star-shaped earrings", null));

        character.update(CharacterRole.FRIEND, "민지", List.of(), HUMAN, "별 귀걸이");
        assertThat(character.getExtraDescriptionEn()).isEqualTo("small star-shaped earrings");

        character.update(CharacterRole.FRIEND, "민지", List.of(), HUMAN, "곰돌이 티셔츠");
        assertThat(character.getExtraDescriptionEn()).isNull();
    }

    @Test
    @DisplayName("변환 결과는 원문이 그대로일 때만 저장한다")
    void ignoreStaleTranslation() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN,
                "곰돌이 티셔츠");

        character.applyExtraDescriptionTranslation("별 귀걸이", new ExtraDescriptionTranslation(true, "small star-shaped earrings", null));

        assertThat(character.getExtraDescriptionEn()).isNull();
    }
}
