package com.harudle.generation.diary.domain;

import com.harudle.common.validation.TextValidator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public record Storyboard(
        String title,
        String castContinuity,
        List<StoryPanel> panels,
        ScenePlan scenePlan,
        List<CastMember> cast
) {

    static final int PANEL_COUNT = 4;
    static final int MAX_TITLE_LENGTH = 100;
    static final int MAX_CAST_SIZE = 8;

    public Storyboard {
        title = normalizeTitle(title);
        castContinuity = TextValidator.normalizeRequired(
                castContinuity,
                "등장인물 연속성은 필수입니다."
        );
        panels = copyAndValidatePanels(panels);
        validateScenePlan(panels, scenePlan);
        cast = copyAndValidateCast(panels, cast);
    }

    public Storyboard(String title, String castContinuity, List<StoryPanel> panels, ScenePlan scenePlan) {
        this(title, castContinuity, panels, scenePlan, null);
    }

    public Storyboard(String title, String castContinuity, List<StoryPanel> panels) {
        this(title, castContinuity, panels, null);
    }

    /**
     * 등장인물 구조가 없는 과거 스토리보드는 {@code cast}를 null로 유지한다.
     * 이때 패널도 등장인물 ID를 가질 수 없다.
     */
    private static List<CastMember> copyAndValidateCast(List<StoryPanel> panels, List<CastMember> cast) {
        if (cast == null) {
            validateNoPanelCastIds(panels);
            return null;
        }
        if (cast.stream().anyMatch(member -> member == null)) {
            throw new StoryboardCastException(StoryboardCastException.Reason.CAST_MISSING, "등장인물 목록에 null을 포함할 수 없습니다.");
        }
        List<CastMember> copiedCast = List.copyOf(cast);
        validateCastSize(copiedCast);
        Set<String> castIds = collectUniqueCastIds(copiedCast);
        validateUniqueProfileRefs(copiedCast);
        validatePanelCastIds(panels, castIds);
        return copiedCast;
    }

    private static void validateNoPanelCastIds(List<StoryPanel> panels) {
        if (panels.stream().anyMatch(panel -> !panel.castIds().isEmpty())) {
            throw new StoryboardCastException(StoryboardCastException.Reason.PANEL_CAST_WITHOUT_CAST, "등장인물 목록 없이 패널 등장인물 ID를 지정할 수 없습니다.");
        }
    }

    private static void validateCastSize(List<CastMember> cast) {
        if (cast.size() > MAX_CAST_SIZE) {
            throw new StoryboardCastException(StoryboardCastException.Reason.CAST_TOO_MANY,
                    "등장인물은 최대 %d명까지 지정할 수 있습니다.".formatted(MAX_CAST_SIZE)
            );
        }
    }

    private static Set<String> collectUniqueCastIds(List<CastMember> cast) {
        Set<String> castIds = new HashSet<>();
        for (CastMember member : cast) {
            if (!castIds.add(member.id())) {
                throw new StoryboardCastException(StoryboardCastException.Reason.CAST_ID_DUPLICATED, "등장인물 ID는 중복될 수 없습니다.");
            }
        }
        return castIds;
    }

    private static void validateUniqueProfileRefs(List<CastMember> cast) {
        Set<String> profileRefs = new HashSet<>();
        for (CastMember member : cast) {
            if (member.registered() && !profileRefs.add(member.profileRef())) {
                throw new StoryboardCastException(StoryboardCastException.Reason.PROFILE_REF_DUPLICATED, "같은 캐릭터 프로필을 두 등장인물에 연결할 수 없습니다.");
            }
        }
    }

    private static void validatePanelCastIds(List<StoryPanel> panels, Set<String> castIds) {
        Set<String> appearedCastIds = new HashSet<>();
        for (StoryPanel panel : panels) {
            if (!castIds.containsAll(panel.castIds())) {
                throw new StoryboardCastException(StoryboardCastException.Reason.PANEL_CAST_ID_UNKNOWN, "패널 등장인물 ID는 등장인물 목록에 있어야 합니다.");
            }
            appearedCastIds.addAll(panel.castIds());
        }
        if (!appearedCastIds.equals(castIds)) {
            throw new StoryboardCastException(StoryboardCastException.Reason.CAST_NOT_IN_PANEL, "모든 등장인물은 최소 한 패널에 등장해야 합니다.");
        }
    }

    private static String normalizeTitle(String title) {
        String normalized = TextValidator.normalizeRequired(title, "제목은 필수입니다.");
        validateTitle(normalized);
        return normalized;
    }

    private static List<StoryPanel> copyAndValidatePanels(List<StoryPanel> panels) {
        validatePanelCount(panels);
        List<StoryPanel> copiedPanels = List.copyOf(panels);
        validatePanelOrder(copiedPanels);
        validateDistinctCaptions(copiedPanels);
        return copiedPanels;
    }

    private static void validateTitle(String title) {
        if (title.codePointCount(0, title.length()) > MAX_TITLE_LENGTH) {
            throw new IllegalArgumentException("제목은 %d자 이하여야 합니다.".formatted(MAX_TITLE_LENGTH));
        }
    }

    private static void validatePanelCount(List<StoryPanel> panels) {
        if (panels == null || panels.size() != PANEL_COUNT) {
            throw new IllegalArgumentException(
                    "스토리보드는 정확히 %d개의 패널로 구성되어야 합니다.".formatted(PANEL_COUNT)
            );
        }
    }

    private static void validatePanelOrder(List<StoryPanel> panels) {
        for (int index = 0; index < panels.size(); index++) {
            StoryPanel panel = panels.get(index);
            int expectedPanelNumber = index + 1;

            if (panel.panelNumber() != expectedPanelNumber) {
                String message = "패널 번호는 1부터 %d까지 순서대로 배치되어야 합니다."
                        .formatted(PANEL_COUNT);
                throw new IllegalArgumentException(message);
            }
        }
    }

    private static void validateDistinctCaptions(List<StoryPanel> panels) {
        long distinctCaptionCount = panels.stream()
                .map(StoryPanel::caption)
                .distinct()
                .count();

        if (distinctCaptionCount != PANEL_COUNT) {
            throw new IllegalArgumentException("각 패널의 캡션은 서로 달라야 합니다.");
        }
    }

    private static void validateScenePlan(List<StoryPanel> panels, ScenePlan scenePlan) {
        if (scenePlan == null) {
            return;
        }
        for (FocalColor focalColor : scenePlan.focalColors()) {
            List<Integer> actualPanels = panels.stream()
                    .filter(panel -> panel.props().stream()
                            .anyMatch(prop -> prop.toLowerCase(Locale.ROOT)
                                    .equals(focalColor.prop().toLowerCase(Locale.ROOT))))
                    .map(StoryPanel::panelNumber)
                    .toList();
            if (!actualPanels.equals(focalColor.panelNumbers())) {
                throw new IllegalArgumentException(
                        "색상 대상 소품은 등장하는 모든 패널의 props와 일치해야 합니다."
                );
            }
        }
    }
}
