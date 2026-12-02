package com.harudle.generation.diary.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.generation.diary.domain.CastSnapshotEntry;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import com.harudle.generation.prompt.domain.GenerationPrompt;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CastGenerationInputTest {

    private static final String KEY = "harudle/references/generation/dev/style.png";
    private static final CastSnapshotEntry ENTRY = new CastSnapshotEntry(
            "c1", UUID.randomUUID(), 3L, "지우", "protagonist", List.of("나"),
            "human-form; round glasses", "mustard yellow hoodie", "bob haircut, dark brown hair"
    );

    @Test
    @DisplayName("후보 스냅샷이 있고 프롬프트가 지원하면 등장인물 구조 프롬프트와 후보를 쓴다")
    void useCastPromptsWithSnapshot() {
        GenerationPrompt prompt = new GenerationPrompt("legacy storyboard", "legacy style", KEY,
                "cast storyboard", "cast style");

        CastGenerationInput input = CastGenerationInput.of(prompt, List.of(ENTRY));
        StoryboardGenerationRequest request = input.storyboardRequest("일기");

        assertThat(input.imageStylePromptText()).isEqualTo("cast style");
        assertThat(request.storyboardPromptText()).isEqualTo("cast storyboard");
        assertThat(request.castContext()).hasValueSatisfying(context ->
                assertThat(context.candidates()).containsExactly(new CastCandidate("c1", "지우", "protagonist",
                        List.of("나"), "human-form; round glasses", "mustard yellow hoodie",
                        "bob haircut, dark brown hair")));
    }

    @Test
    @DisplayName("후보 스냅샷이 없으면 기존 프롬프트와 응답 형식을 쓴다")
    void useLegacyPromptsWithoutSnapshot() {
        GenerationPrompt prompt = new GenerationPrompt("legacy storyboard", "legacy style", KEY,
                "cast storyboard", "cast style");

        CastGenerationInput input = CastGenerationInput.of(prompt, List.of());

        assertThat(input.imageStylePromptText()).isEqualTo("legacy style");
        assertThat(input.storyboardRequest("일기").usesCast()).isFalse();
        assertThat(input.storyboardRequest("일기").storyboardPromptText()).isEqualTo("legacy storyboard");
    }

    @Test
    @DisplayName("프롬프트가 등록 캐릭터를 지원하지 않으면 스냅샷이 있어도 기존 방식으로 생성한다")
    void useLegacyPromptsWhenPromptDoesNotSupportCast() {
        GenerationPrompt prompt = new GenerationPrompt("legacy storyboard", "legacy style", KEY);

        CastGenerationInput input = CastGenerationInput.of(prompt, List.of(ENTRY));

        assertThat(input.storyboardRequest("일기").usesCast()).isFalse();
        assertThat(input.imageStylePromptText()).isEqualTo("legacy style");
    }
}
