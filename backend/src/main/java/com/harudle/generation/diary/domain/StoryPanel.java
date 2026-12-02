package com.harudle.generation.diary.domain;

import com.harudle.common.validation.TextValidator;
import java.util.List;

public record StoryPanel(
        int panelNumber,
        String caption,
        String scene,
        String characters,
        String emotion,
        List<String> props,
        List<String> castIds
) {

    private static final int MIN_PANEL_NUMBER = 1;
    private static final int MAX_CAPTION_LENGTH = 24;
    private static final int MAX_PROP_COUNT = 3;

    public StoryPanel {
        validatePanelNumber(panelNumber);
        caption = normalizeCaption(caption);
        scene = TextValidator.normalizeRequired(scene, "장면은 필수입니다.");
        characters = TextValidator.normalizeRequired(characters, "등장인물은 필수입니다.");
        emotion = TextValidator.normalizeRequired(emotion, "감정은 필수입니다.");
        props = normalizeProps(props);
        castIds = normalizeCastIds(castIds);
    }

    public StoryPanel(
            int panelNumber,
            String caption,
            String scene,
            String characters,
            String emotion,
            List<String> props
    ) {
        this(panelNumber, caption, scene, characters, emotion, props, List.of());
    }

    /** 등장인물 구조가 없는 과거 스토리보드는 {@code castIds}가 없으므로 빈 목록으로 읽는다. */
    private static List<String> normalizeCastIds(List<String> castIds) {
        if (castIds == null) {
            return List.of();
        }
        if (castIds.stream().anyMatch(castId -> castId == null)) {
            throw new StoryboardCastException(StoryboardCastException.Reason.PANEL_CAST_ID_INVALID, "패널 등장인물 ID에 null을 포함할 수 없습니다.");
        }
        List<String> normalized = castIds.stream().map(String::strip).toList();
        if (normalized.stream().anyMatch(castId -> !CastMember.ID_PATTERN.matcher(castId).matches())) {
            throw new StoryboardCastException(StoryboardCastException.Reason.PANEL_CAST_ID_INVALID, "패널 등장인물 ID는 p1부터 p99까지의 형식이어야 합니다.");
        }
        if (normalized.stream().distinct().count() != normalized.size()) {
            throw new StoryboardCastException(StoryboardCastException.Reason.PANEL_CAST_ID_INVALID, "한 패널에 같은 등장인물 ID를 중복 지정할 수 없습니다.");
        }
        return normalized;
    }

    private static String normalizeCaption(String caption) {
        String normalized = TextValidator.normalizeRequired(caption, "캡션은 필수입니다.");
        validateCaption(normalized);
        return normalized;
    }

    private static List<String> normalizeProps(List<String> props) {
        validateProps(props);
        return props.stream()
                .map(prop -> TextValidator.normalizeRequired(prop, "소품은 필수입니다."))
                .toList();
    }

    private static void validatePanelNumber(int panelNumber) {
        if (panelNumber < MIN_PANEL_NUMBER || panelNumber > Storyboard.PANEL_COUNT) {
            throw new IllegalArgumentException(
                    "패널 번호는 %d 이상 %d 이하여야 합니다."
                            .formatted(MIN_PANEL_NUMBER, Storyboard.PANEL_COUNT)
            );
        }
    }

    private static void validateCaption(String caption) {
        if (caption.contains("\n") || caption.contains("\r")) {
            throw new IllegalArgumentException("캡션은 한 줄이어야 합니다.");
        }
        if (caption.codePointCount(0, caption.length()) > MAX_CAPTION_LENGTH) {
            throw new IllegalArgumentException("캡션은 %d자 이하여야 합니다.".formatted(MAX_CAPTION_LENGTH));
        }
    }

    private static void validateProps(List<String> props) {
        if (props == null) {
            throw new IllegalArgumentException("소품 목록은 필수입니다.");
        }
        if (props.size() > MAX_PROP_COUNT) {
            throw new IllegalArgumentException(
                    "소품은 최대 %d개까지 지정할 수 있습니다.".formatted(MAX_PROP_COUNT)
            );
        }
    }
}
