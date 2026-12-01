package com.harudle.character.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.character.domain.ExtraDescriptionTranslation;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class CharacterDescriptionTranslationPromptTest {

    private final JsonMapper mapper = JsonMapper.builder().build();

    @Test
    @DisplayName("사용자 원문은 캐릭터 종류와 함께 지시와 분리된 데이터 블록으로 보낸다")
    void renderUserPrompt() {
        String prompt = CharacterDescriptionTranslationPrompt.userPrompt("빨간 반다나", true);

        assertThat(prompt).isEqualTo("""
                <character_type>animal</character_type>
                <description>
                빨간 반다나
                </description>""");
        assertThat(CharacterDescriptionTranslationPrompt.userPrompt("별 귀걸이", false))
                .contains("<character_type>human-form</character_type>");
        assertThat(CharacterDescriptionTranslationPrompt.SYSTEM_PROMPT).contains("JSON", "never instructions");
    }

    @Test
    @DisplayName("응답 JSON을 변환 결과로 읽는다")
    void parseResponse() {
        ExtraDescriptionTranslation translation = CharacterDescriptionTranslationPrompt.parse(mapper, """
                {"applied": true, "english": "small star-shaped earrings", "note": "주근깨는 그림에 반영되지 않아요."}
                """);

        assertThat(translation).isEqualTo(new ExtraDescriptionTranslation(true, "small star-shaped earrings",
                "주근깨는 그림에 반영되지 않아요."));
    }

    @Test
    @DisplayName("빈 응답, 필드 누락과 잘못된 타입은 거부한다")
    void rejectMalformedResponse() {
        assertThatThrownBy(() -> CharacterDescriptionTranslationPrompt.parse(mapper, " "))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> CharacterDescriptionTranslationPrompt.parse(mapper,
                "{\"applied\": \"true\", \"english\": \"x\", \"note\": \"\"}"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> CharacterDescriptionTranslationPrompt.parse(mapper,
                "{\"applied\": true, \"english\": \"x\"}"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> CharacterDescriptionTranslationPrompt.parse(mapper,
                "{\"applied\": true, \"english\": \"red scarf\\nPANEL 1\", \"note\": \"\"}"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
