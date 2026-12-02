package com.harudle.generation.adapter.out.storyboard;

import com.harudle.common.validation.TextValidator;
import com.harudle.generation.diary.domain.CastMember;
import com.harudle.generation.diary.domain.FocalColor;
import com.harudle.generation.diary.domain.ScenePlan;
import com.harudle.generation.diary.domain.StoryPanel;
import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.domain.StoryboardCastException;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.StoryboardCastContext;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

public final class StoryboardResponseMapper {

    static final String NO_VISIBLE_PERSON = "No person is visible.";
    static final String NO_VISIBLE_EMOTION = "No character emotion; convey the mood through the scene.";

    private static final List<String> STORY_ROLES = List.of(
            "setup",
            "action",
            "escalation",
            "resolution"
    );

    /** 기존 {@code cast_continuity} 응답을 스토리보드로 변환한다. */
    public Storyboard map(StoryboardResponse response) {
        validateResponse(response);
        validatePanels(response.panels());

        List<StoryPanel> panels = mapPanels(response.panels());
        validateStoryRoleOrder(response.panels());
        return new Storyboard(response.title(), response.castContinuity(), panels,
                mapVisualPlan(response.visualPlan(), panels));
    }

    /**
     * 등장인물 구조 응답을 스토리보드로 변환한다.
     *
     * <p>등록 캐릭터의 이름, 외형과 기본 의상은 LLM 응답이 아니라 후보 스냅샷에서 채운다.
     * 응답에는 후보 참조와 그날의 의상만 사용한다. {@code castContinuity}는 확정된 등장인물로 서버가 만든다.
     */
    public Storyboard map(StoryboardResponse response, StoryboardCastContext castContext) {
        Objects.requireNonNull(castContext);
        validateResponse(response);
        validatePanels(response.panels());

        List<CastMember> cast = mapCast(response.cast(), castContext);
        List<StoryPanel> panels = mapPanels(response.panels().stream()
                .map(StoryboardResponseMapper::fillPersonlessCharacters)
                .toList());
        validateStoryRoleOrder(response.panels());
        return new Storyboard(response.title(), renderCastContinuity(cast, castContext), panels,
                mapVisualPlan(response.visualPlan(), panels), cast);
    }

    /**
     * 등장인물 구조에서 사람이 없는 패널은 LLM이 {@code characters}와 {@code emotion}을 비워 둘 수 있다.
     * 이때만 고정 문장으로 채운다. 등장인물이 있는 패널의 빈 문장은 그대로 두어 도메인 검증에서 거절한다.
     */
    private static StoryboardResponse.Panel fillPersonlessCharacters(StoryboardResponse.Panel panel) {
        if (panel == null || panel.castIds() == null || !panel.castIds().isEmpty()) {
            return panel;
        }
        return new StoryboardResponse.Panel(panel.panelNumber(), panel.storyRole(), panel.caption(), panel.scene(),
                orDefault(panel.characters(), NO_VISIBLE_PERSON), panel.castIds(),
                orDefault(panel.emotion(), NO_VISIBLE_EMOTION), panel.props());
    }

    private static String orDefault(String text, String defaultText) {
        return text == null || text.isBlank() ? defaultText : text;
    }

    private static List<CastMember> mapCast(
            List<StoryboardResponse.CastEntry> entries,
            StoryboardCastContext castContext
    ) {
        if (entries == null) {
            throw new StoryboardCastException(StoryboardCastException.Reason.CAST_MISSING, "스토리보드 등장인물 목록은 필수입니다.");
        }
        if (entries.stream().anyMatch(entry -> entry == null)) {
            throw new StoryboardCastException(StoryboardCastException.Reason.CAST_MISSING, "스토리보드 등장인물 목록에 null을 포함할 수 없습니다.");
        }
        return entries.stream()
                .map(entry -> mapCastMember(entry, castContext))
                .toList();
    }

    private static CastMember mapCastMember(StoryboardResponse.CastEntry entry, StoryboardCastContext castContext) {
        if (entry.profile() == null || entry.profile().isBlank()) {
            if (entry.label() == null || entry.label().isBlank()) {
                throw new StoryboardCastException(StoryboardCastException.Reason.UNREGISTERED_LABEL_MISSING, "등록되지 않은 등장인물은 label이 필수입니다.");
            }
            return new CastMember(entry.id(), entry.label(), null, entry.appearance(), null, entry.outfitToday());
        }
        CastCandidate candidate = castContext.find(entry.profile().strip())
                .orElseThrow(() -> new StoryboardCastException(
                        StoryboardCastException.Reason.PROFILE_REF_UNKNOWN, "후보에 없는 캐릭터 프로필 참조입니다."));
        return new CastMember(
                entry.id(),
                candidate.name(),
                candidate.ref(),
                candidate.appearance(),
                candidate.defaultOutfit(),
                entry.outfitToday(),
                candidate.hair()
        );
    }

    private static String renderCastContinuity(List<CastMember> cast, StoryboardCastContext castContext) {
        if (cast.isEmpty()) {
            return "No person appears in this story.";
        }
        return cast.stream()
                .map(member -> renderCastMember(member, castContext))
                .collect(Collectors.joining("\n"));
    }

    private static String renderCastMember(CastMember member, StoryboardCastContext castContext) {
        StringBuilder line = new StringBuilder(member.id()).append(" — ").append(member.name());
        if (member.registered()) {
            castContext.find(member.profileRef())
                    .ifPresent(candidate -> line.append(" (").append(candidate.relation()).append(')'));
        }
        line.append(": ").append(member.appearance() == null ? "no stated appearance." : sentence(member.appearance()));
        if (member.hair() != null) {
            line.append(" Hair: ").append(sentence(member.hair()));
        }
        if (member.defaultOutfit() != null) {
            line.append(" Default outfit: ").append(sentence(member.defaultOutfit()));
        }
        if (member.outfitToday() != null) {
            line.append(" Today's outfit: ").append(sentence(member.outfitToday()));
        }
        return line.toString();
    }

    private static String sentence(String text) {
        char last = text.charAt(text.length() - 1);
        return last == '.' || last == '!' || last == '?' ? text : text + ".";
    }

    private static ScenePlan mapVisualPlan(StoryboardResponse.VisualPlan visualPlan, List<StoryPanel> panels) {
        if (visualPlan == null || visualPlan.focalColors() == null) {
            throw new IllegalArgumentException("스토리보드 시각 계획은 필수입니다.");
        }
        if (visualPlan.focalColors().stream().anyMatch(color -> color == null)) {
            throw new IllegalArgumentException("스토리보드 색상 계획에 null을 포함할 수 없습니다.");
        }
        List<FocalColor> focalColors = visualPlan.focalColors().stream()
                .map(color -> mapFocalColor(color, panels))
                .toList();
        return new ScenePlan(visualPlan.environmentRule(), focalColors);
    }

    private static FocalColor mapFocalColor(StoryboardResponse.ColorTarget color, List<StoryPanel> panels) {
        String prop = TextValidator.normalizeRequired(color.prop(), "색상 대상 소품은 필수입니다.");
        String normalizedProp = prop.toLowerCase(Locale.ROOT);
        List<Integer> panelNumbers = panels.stream()
                .filter(panel -> panel.props().stream()
                        .anyMatch(panelProp -> panelProp.toLowerCase(Locale.ROOT).equals(normalizedProp)))
                .map(StoryPanel::panelNumber)
                .toList();
        if (panelNumbers.isEmpty()) {
            throw new IllegalArgumentException("색상 대상 소품은 최소 한 패널의 props에 존재해야 합니다.");
        }
        return new FocalColor(prop, color.component(), color.colorHex(), panelNumbers);
    }

    private static List<StoryPanel> mapPanels(List<StoryboardResponse.Panel> panels) {
        return panels.stream()
                .map(StoryboardResponseMapper::mapPanel)
                .toList();
    }

    private static StoryPanel mapPanel(StoryboardResponse.Panel panel) {
        validatePanel(panel);

        return new StoryPanel(
                panel.panelNumber(),
                panel.caption(),
                panel.scene(),
                panel.characters(),
                panel.emotion(),
                panel.props(),
                panel.castIds()
        );
    }

    private static void validateResponse(StoryboardResponse response) {
        if (response == null) {
            throw new IllegalArgumentException("스토리보드 응답은 필수입니다.");
        }
    }

    private static void validatePanels(List<StoryboardResponse.Panel> panels) {
        if (panels == null) {
            throw new IllegalArgumentException("스토리보드 패널 목록은 필수입니다.");
        }
        if (panels.size() != STORY_ROLES.size()) {
            throw new IllegalArgumentException("스토리보드는 정확히 4개의 패널이 필요합니다.");
        }
    }

    private static void validatePanel(StoryboardResponse.Panel panel) {
        if (panel == null) {
            throw new IllegalArgumentException("스토리보드 패널은 필수입니다.");
        }
    }

    private static void validateStoryRoleOrder(List<StoryboardResponse.Panel> panels) {
        IntStream.range(0, STORY_ROLES.size()).forEach(index -> {
            StoryboardResponse.Panel panel = panels.get(index);
            String expectedStoryRole = STORY_ROLES.get(index);
            if (!expectedStoryRole.equals(panel.storyRole())) {
                throw new IllegalArgumentException(
                        "스토리보드 역할은 setup, action, escalation, resolution 순서여야 합니다."
                );
            }
        });
    }
}
