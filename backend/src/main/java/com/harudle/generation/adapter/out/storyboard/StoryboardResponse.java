package com.harudle.generation.adapter.out.storyboard;

import java.util.List;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/**
 * 스토리보드 LLM 응답이다.
 *
 * <p>기존 형식은 {@code castContinuity}를, 등장인물 구조 형식은 {@code cast}와 패널별 {@code castIds}를 채운다.
 */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record StoryboardResponse(
        String title,
        String castContinuity,
        List<CastEntry> cast,
        List<Panel> panels,
        VisualPlan visualPlan
) {

    public StoryboardResponse(String title, String castContinuity, List<Panel> panels, VisualPlan visualPlan) {
        this(title, castContinuity, null, panels, visualPlan);
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record CastEntry(String id, String profile, String label, String appearance, String outfitToday) {
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record VisualPlan(String environmentRule, List<ColorTarget> focalColors) {
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record ColorTarget(String prop, String component, String colorHex, List<Integer> panelNumbers) {
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Panel(
            int panelNumber,
            String storyRole,
            String caption,
            String scene,
            String characters,
            List<String> castIds,
            String emotion,
            List<String> props
    ) {

        public Panel(
                int panelNumber,
                String storyRole,
                String caption,
                String scene,
                String characters,
                String emotion,
                List<String> props
        ) {
            this(panelNumber, storyRole, caption, scene, characters, null, emotion, props);
        }
    }
}
