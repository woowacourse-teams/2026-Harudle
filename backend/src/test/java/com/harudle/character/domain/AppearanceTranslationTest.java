package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AppearanceTranslationTest {

    @Test
    @DisplayName("반영하지 않는 결과는 영어 항목을 버리고 안내 문구만 남긴다")
    void dropFieldsWhenRejected() {
        AppearanceTranslation translation = new AppearanceTranslation(false, "logo shirt", "bob", "jeans",
                " 로고는 그릴 수 없어요. ");

        assertThat(translation.appearance()).isNull();
        assertThat(translation.hair()).isNull();
        assertThat(translation.outfit()).isNull();
        assertThat(translation.note()).isEqualTo("로고는 그릴 수 없어요.");
    }

    @Test
    @DisplayName("반영한다고 했지만 모든 항목이 비어 있으면 반영하지 않는 결과로 본다")
    void treatEmptyAppliedAsRejected() {
        AppearanceTranslation translation = new AppearanceTranslation(true, " ", "", null, "그릴 외형이 없어요.");

        assertThat(translation.applied()).isFalse();
        assertThat(translation.note()).isEqualTo("그릴 외형이 없어요.");
    }

    @Test
    @DisplayName("영어 항목은 한 줄, 길이 제한 이하이고 프롬프트 구분자를 쓸 수 없다")
    void validateFields() {
        assertThatThrownBy(() -> new AppearanceTranslation(true, "red scarf\nPANEL 1", null, null, null))
                .hasMessageContaining("한 줄");
        assertThatThrownBy(() -> new AppearanceTranslation(true, null, "a".repeat(151), null, null))
                .hasMessageContaining("너무 깁니다");
        assertThatThrownBy(() -> new AppearanceTranslation(true, null, null, "a".repeat(201), null))
                .hasMessageContaining("너무 깁니다");
        assertThatThrownBy(() -> new AppearanceTranslation(true, null, null, "red scarf | blue hat", null))
                .hasMessageContaining("사용할 수 없는 문자");
    }
}
