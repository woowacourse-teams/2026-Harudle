package com.harudle.generation.diary.service;

import com.harudle.generation.diary.domain.CastSnapshotEntry;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.StoryboardCastContext;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import com.harudle.generation.prompt.domain.GenerationPrompt;
import java.util.List;
import java.util.Optional;

/**
 * 한 생성에 쓸 프롬프트와 등록 캐릭터 후보를 정한다.
 *
 * <p>접수 때 남긴 후보 스냅샷이 있고 프롬프트 버전이 등록 캐릭터를 지원할 때만 등장인물 구조 프롬프트와
 * 응답 형식을 쓴다. 그 밖에는 기존 프롬프트와 {@code cast_continuity} 응답 형식을 그대로 쓴다.
 */
record CastGenerationInput(
        String storyboardPromptText,
        String imageStylePromptText,
        Optional<StoryboardCastContext> castContext
) {

    static CastGenerationInput of(GenerationPrompt prompt, List<CastSnapshotEntry> castSnapshot) {
        if (castSnapshot.isEmpty() || !prompt.supportsCast()) {
            return new CastGenerationInput(
                    prompt.getStoryboardPromptText(),
                    prompt.getImageStylePromptText(),
                    Optional.empty()
            );
        }
        List<CastCandidate> candidates = castSnapshot.stream()
                .map(entry -> new CastCandidate(
                        entry.ref(),
                        entry.name(),
                        entry.relation(),
                        entry.aliases(),
                        entry.appearance(),
                        entry.defaultOutfit(),
                        entry.hair()
                ))
                .toList();
        return new CastGenerationInput(
                prompt.getCastStoryboardPromptText(),
                prompt.getCastImageStylePromptText(),
                Optional.of(new StoryboardCastContext(candidates))
        );
    }

    StoryboardGenerationRequest storyboardRequest(String diaryText) {
        StoryboardGenerationRequest request = new StoryboardGenerationRequest(diaryText, storyboardPromptText);
        return castContext.map(request::withCastContext).orElse(request);
    }
}
