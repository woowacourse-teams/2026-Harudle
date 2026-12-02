package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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
    private static final String APPEARANCE = "짙은 갈색 단발에 동그란 안경";

    @Test
    @DisplayName("이름, 별칭과 외형 설명을 정규화하고 이름과 같은 별칭은 제외한다")
    void normalizeNameAndAliases() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, " 민지 ",
                List.of(" 민지야 ", "민지", "민지랑"), "  ");

        assertThat(character.getName()).isEqualTo("민지");
        assertThat(character.getAliases()).containsExactly("민지야", "민지랑");
        assertThat(character.getAppearanceText()).isNull();
        assertThat(character.namesForMatching()).containsExactly("민지", "민지야", "민지랑");
    }

    @ParameterizedTest
    @ValueSource(strings = {"민지<", "민지>", "민|지", "민지,지우"})
    @DisplayName("요청 프롬프트의 구분자로 쓰는 문자는 이름에 쓸 수 없다")
    void rejectForbiddenCharactersInName(String name) {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, name, List.of(), null))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("name"));
    }

    @Test
    @DisplayName("이름은 20자 이하이고 한 줄이어야 한다")
    void validateNameLengthAndLine() {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "가".repeat(21), List.of(), null))
                .hasMessageContaining("20자");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민\n지", List.of(), null))
                .hasMessageContaining("한 줄");
    }

    @Test
    @DisplayName("별칭은 최대 10개이며 중복될 수 없다")
    void validateAliases() {
        List<String> tooMany = IntStream.rangeClosed(1, 11).mapToObj(i -> "별칭" + i).toList();

        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", tooMany, null))
                .hasMessageContaining("최대 10개");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지",
                List.of("민지야", " 민지야"), null))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("aliases"));
    }

    @Test
    @DisplayName("외형 설명은 150자 이하이고 한 줄이어야 한다")
    void validateAppearanceText() {
        assertThat(new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), "가".repeat(150))
                .getAppearanceText()).hasSize(150);
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(),
                "가".repeat(151)))
                .hasMessageContaining("150자");
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(),
                "단발\r안경"))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("appearance"));
    }

    @Test
    @DisplayName("반려동물은 어떤 동물인지 알아야 하므로 외형 설명이 필수다")
    void requirePetAppearance() {
        assertThatThrownBy(() -> new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), " "))
                .isInstanceOfSatisfying(InvalidCharacterException.class,
                        exception -> assertThat(exception.getField()).isEqualTo("appearance"));
        assertThat(new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), null)
                .getAppearanceStatus()).isEqualTo(AppearanceStatus.NONE);
    }

    @Test
    @DisplayName("외형 설명이 없으면 NONE, 있으면 변환 대기로 시작한다")
    void startStatus() {
        UserCharacter none = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), null);
        UserCharacter pending = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), APPEARANCE);

        assertThat(none.needsAppearanceTranslation()).isFalse();
        assertThat(pending.getAppearanceStatus()).isEqualTo(AppearanceStatus.PENDING);
        assertThat(pending.needsAppearanceTranslation()).isTrue();
    }

    @Test
    @DisplayName("변환 결과에 따라 반영 또는 거절 상태와 안내 문구를 저장한다")
    void applyTranslationResult() {
        UserCharacter applied = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), APPEARANCE);
        UserCharacter rejected = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), "아이유처럼 생김");

        assertThat(applied.applyAppearanceTranslation(APPEARANCE, false, new AppearanceTranslation(true,
                "round glasses", "chin-length bob, dark brown hair", null, "주근깨는 그림에 반영되지 않아요.")))
                .isTrue();
        rejected.applyAppearanceTranslation("아이유처럼 생김", false,
                AppearanceTranslation.rejected("실제 인물을 닮게 그릴 수는 없어요."));

        assertThat(applied.getAppearanceStatus()).isEqualTo(AppearanceStatus.APPLIED);
        assertThat(applied.getPromptAppearance()).isEqualTo("round glasses");
        assertThat(applied.getPromptHair()).isEqualTo("chin-length bob, dark brown hair");
        assertThat(applied.getPromptOutfit()).isNull();
        assertThat(applied.getAppearanceNote()).isEqualTo("주근깨는 그림에 반영되지 않아요.");
        assertThat(rejected.getAppearanceStatus()).isEqualTo(AppearanceStatus.REJECTED);
        assertThat(rejected.getPromptHair()).isNull();
        assertThat(rejected.getAppearanceNote()).isEqualTo("실제 인물을 닮게 그릴 수는 없어요.");
    }

    @Test
    @DisplayName("반영하지 않는 결과에 안내 문구가 없으면 기본 안내 문구를 남긴다")
    void fillDefaultRejectedNote() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), "착하고 잘 웃음");

        character.applyAppearanceTranslation("착하고 잘 웃음", false, AppearanceTranslation.rejected(null));

        assertThat(character.getAppearanceStatus()).isEqualTo(AppearanceStatus.REJECTED);
        assertThat(character.getAppearanceNote()).isEqualTo(UserCharacter.NOTHING_DRAWABLE_NOTE);
    }

    @Test
    @DisplayName("반려동물은 머리와 의상을 버리고, 어떤 동물인지 나오지 않으면 반영하지 않는다")
    void applyPetTranslation() {
        UserCharacter kong = new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(), "흰색 말티즈");
        UserCharacter unknown = new UserCharacter(USER_ID, CharacterRole.PET, "나비", List.of(), "귀여움");

        kong.applyAppearanceTranslation("흰색 말티즈", true,
                new AppearanceTranslation(true, "white maltese dog", "fluffy hair", "red coat", null));
        unknown.applyAppearanceTranslation("귀여움", true, new AppearanceTranslation(true, null, null, "red coat", null));

        assertThat(kong.getPromptAppearance()).isEqualTo("white maltese dog");
        assertThat(kong.getPromptHair()).isNull();
        assertThat(kong.getPromptOutfit()).isNull();
        assertThat(unknown.getAppearanceStatus()).isEqualTo(AppearanceStatus.REJECTED);
        assertThat(unknown.getAppearanceNote()).isEqualTo(UserCharacter.UNKNOWN_PET_NOTE);
    }

    @Test
    @DisplayName("외형 설명이나 사람·반려동물 구분이 바뀌면 이전 변환 결과를 지우고 다시 변환한다")
    void resetTranslationWhenSourceChanges() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "콩이", List.of(), "빨간 반다나");
        character.applyAppearanceTranslation("빨간 반다나", false,
                new AppearanceTranslation(true, "red bandana", null, null, null));

        character.update(CharacterRole.FRIEND, "콩이", List.of("콩"), "빨간 반다나");
        assertThat(character.getAppearanceStatus()).isEqualTo(AppearanceStatus.APPLIED);

        character.update(CharacterRole.PET, "콩이", List.of(), "빨간 반다나");
        assertThat(character.getAppearanceStatus()).isEqualTo(AppearanceStatus.PENDING);
        assertThat(character.getPromptAppearance()).isNull();
    }

    @Test
    @DisplayName("사람으로 시작한 변환이 반려동물로 바꾼 뒤 늦게 도착하면 버리고 변환 대기로 둔다")
    void ignoreTranslationFromPreviousRole() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "콩이", List.of(), "흰색, 빨간 반다나");
        character.update(CharacterRole.PET, "콩이", List.of(), "흰색, 빨간 반다나");

        boolean applied = character.applyAppearanceTranslation("흰색, 빨간 반다나", false,
                new AppearanceTranslation(true, "red bandana", "white hair", null, null));

        assertThat(applied).isFalse();
        assertThat(character.getAppearanceStatus()).isEqualTo(AppearanceStatus.PENDING);
        assertThat(character.getPromptAppearance()).isNull();
        assertThat(character.applyAppearanceTranslation("흰색, 빨간 반다나", true,
                new AppearanceTranslation(true, "white dog, red bandana", null, null, null))).isTrue();
        assertThat(character.getPromptAppearance()).isEqualTo("white dog, red bandana");
    }

    @Test
    @DisplayName("변환 결과는 원문이 그대로일 때만 저장하고 설명을 지우면 NONE으로 돌아간다")
    void ignoreStaleTranslation() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), "곰돌이 티셔츠");

        assertThat(character.applyAppearanceTranslation("별 귀걸이", false,
                new AppearanceTranslation(true, "star earrings", null, null, null))).isFalse();
        assertThat(character.getPromptAppearance()).isNull();

        character.update(CharacterRole.FRIEND, "민지", List.of(), " ");
        assertThat(character.getAppearanceStatus()).isEqualTo(AppearanceStatus.NONE);
    }
}
