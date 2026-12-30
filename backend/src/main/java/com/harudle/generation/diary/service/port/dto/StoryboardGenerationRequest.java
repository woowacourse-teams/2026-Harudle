package com.harudle.generation.diary.service.port.dto;

import com.harudle.common.validation.TextValidator;
import com.harudle.generation.diary.service.port.StoryboardAttemptContext;
import java.util.Objects;
import java.util.Optional;

/**
 * 스토리보드 생성 요청이다.
 *
 * <p>{@code castContext}가 비어 있으면 기존 {@code cast_continuity} 응답 형식을 사용한다.
 * 값이 있으면 등장인물 구조 응답 형식을 사용하고, 등록 캐릭터의 외형은 이 후보 스냅샷에서 채운다.
 */
public record StoryboardGenerationRequest(
        String diaryText,
        String storyboardPromptText,
        Optional<StoryboardAttemptContext> attemptContext,
        Optional<StoryboardCastContext> castContext
) {

    public StoryboardGenerationRequest(String diaryText, String storyboardPromptText) {
        this(diaryText, storyboardPromptText, Optional.empty(), Optional.empty());
    }

    public StoryboardGenerationRequest(
            String diaryText,
            String storyboardPromptText,
            Optional<StoryboardAttemptContext> attemptContext
    ) {
        this(diaryText, storyboardPromptText, attemptContext, Optional.empty());
    }

    public StoryboardGenerationRequest {
        diaryText = TextValidator.normalizeRequired(diaryText, "일기 내용은 필수입니다.");
        storyboardPromptText = TextValidator.normalizeRequired(
                storyboardPromptText,
                "스토리보드 프롬프트는 필수입니다."
        );
        Objects.requireNonNull(attemptContext, "스토리보드 호출 컨텍스트 선택값은 필수입니다.");
        Objects.requireNonNull(castContext, "스토리보드 등장인물 컨텍스트 선택값은 필수입니다.");
    }

    public StoryboardGenerationRequest withAttemptContext(StoryboardAttemptContext context) {
        return new StoryboardGenerationRequest(diaryText, storyboardPromptText, Optional.of(context), castContext);
    }

    public StoryboardGenerationRequest withCastContext(StoryboardCastContext context) {
        return new StoryboardGenerationRequest(diaryText, storyboardPromptText, attemptContext, Optional.of(context));
    }

    public boolean usesCast() {
        return castContext.isPresent();
    }

    @Override
    public String toString() {
        return "StoryboardGenerationRequest[diaryText=<redacted>]";
    }
}
