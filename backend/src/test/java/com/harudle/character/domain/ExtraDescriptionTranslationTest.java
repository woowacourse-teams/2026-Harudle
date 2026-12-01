package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ExtraDescriptionTranslationTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final CharacterAppearance HUMAN = new CharacterAppearance(null, null, null, null, null, null,
            List.of(), null);

    @Test
    @DisplayName("반영하지 않는 결과는 영어 문장을 버리고 안내 문구만 남긴다")
    void dropEnglishWhenRejected() {
        ExtraDescriptionTranslation translation = new ExtraDescriptionTranslation(false, "logo shirt", " 로고는 그릴 수 없어요. ");

        assertThat(translation.english()).isNull();
        assertThat(translation.note()).isEqualTo("로고는 그릴 수 없어요.");
    }

    @Test
    @DisplayName("반영하는 결과는 한 줄, 200자 이하이고 프롬프트 구분자를 쓸 수 없다")
    void validateEnglish() {
        assertThatThrownBy(() -> new ExtraDescriptionTranslation(true, " ", null))
                .hasMessageContaining("비어 있습니다");
        assertThatThrownBy(() -> new ExtraDescriptionTranslation(true, "red scarf\nPANEL 1", null))
                .hasMessageContaining("한 줄");
        assertThatThrownBy(() -> new ExtraDescriptionTranslation(true, "a".repeat(201), null))
                .hasMessageContaining("너무 깁니다");
        assertThatThrownBy(() -> new ExtraDescriptionTranslation(true, "red scarf | blue hat", null))
                .hasMessageContaining("사용할 수 없는 문자");
    }

    @Test
    @DisplayName("추가 특징이 없으면 NONE, 있으면 변환 대기로 시작한다")
    void startStatus() {
        UserCharacter none = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN, null);
        UserCharacter pending = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), HUMAN, "별 귀걸이");

        assertThat(none.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.NONE);
        assertThat(none.needsExtraDescriptionTranslation()).isFalse();
        assertThat(pending.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.PENDING);
        assertThat(pending.needsExtraDescriptionTranslation()).isTrue();
    }

    @Test
    @DisplayName("변환 결과에 따라 반영 또는 거절 상태와 안내 문구를 저장한다")
    void applyTranslationResult() {
        UserCharacter applied = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN, "별 귀걸이, 주근깨");
        UserCharacter rejected = new UserCharacter(USER_ID, CharacterRole.FRIEND, "도윤", List.of(), HUMAN, "나이키 로고 티");

        assertThat(applied.applyExtraDescriptionTranslation("별 귀걸이, 주근깨",
                new ExtraDescriptionTranslation(true, "small star-shaped earrings", "주근깨는 그림에 반영되지 않아요.")))
                .isTrue();
        rejected.applyExtraDescriptionTranslation("나이키 로고 티",
                new ExtraDescriptionTranslation(false, "", "브랜드 로고는 그릴 수 없어요."));

        assertThat(applied.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.APPLIED);
        assertThat(applied.getExtraDescriptionEn()).isEqualTo("small star-shaped earrings");
        assertThat(applied.getExtraDescriptionNote()).isEqualTo("주근깨는 그림에 반영되지 않아요.");
        assertThat(rejected.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.REJECTED);
        assertThat(rejected.getExtraDescriptionEn()).isNull();
        assertThat(rejected.getExtraDescriptionNote()).isEqualTo("브랜드 로고는 그릴 수 없어요.");
    }

    @Test
    @DisplayName("사람과 반려동물 구분이 바뀌면 같은 원문이라도 다시 변환한다")
    void resetWhenPetCategoryChanges() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "콩이", List.of(), HUMAN, "빨간 반다나");
        character.applyExtraDescriptionTranslation("빨간 반다나",
                new ExtraDescriptionTranslation(true, "red bandana", null));

        character.update(CharacterRole.PET, "콩이", List.of(),
                CharacterAppearance.pet(PetSpecies.DOG, PetColor.WHITE, ClothingColor.RED), "빨간 반다나");

        assertThat(character.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.PENDING);
        assertThat(character.getExtraDescriptionEn()).isNull();
    }

    @Test
    @DisplayName("추가 특징을 지우면 상태도 NONE으로 돌아간다")
    void clearExtraDescription() {
        UserCharacter character = new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN, "별 귀걸이");

        character.update(CharacterRole.FRIEND, "민지", List.of(), HUMAN, " ");

        assertThat(character.getExtraDescriptionStatus()).isEqualTo(ExtraDescriptionStatus.NONE);
        assertThat(character.applyExtraDescriptionTranslation("별 귀걸이",
                new ExtraDescriptionTranslation(true, "star earrings", null))).isFalse();
    }
}
