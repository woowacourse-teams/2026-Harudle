package com.harudle.generation.adapter.out.gemini;

import com.harudle.generation.diary.domain.CastMember;
import com.harudle.generation.diary.domain.FocalColor;
import com.harudle.generation.diary.domain.ScenePlan;
import com.harudle.generation.diary.domain.StoryPanel;
import com.harudle.generation.diary.domain.Storyboard;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

public final class DiaryImagePromptRenderer {

    private static final String TITLE_PREFIX = "# ";
    private static final String CREATOR_HANDLE = "@harudle.official";
    private static final String PANEL_HEADER_FORMAT = "Panel %d — %s — %s:";
    private static final String CAPTION_POSITION_RULE = "Place this caption inside the upper-left area "
            + "of this panel with consistent inner padding. Use clean scene negative space behind it; "
            + "never place it below the scene, outside the panel, in a separate caption band or strip, "
            + "or across a panel divider.";
    private static final String SCENE_OBJECT_TEXT_RULE = "Inside scene objects—including phones, screens, "
            + "chats, documents, signs, clocks, and packaging—render no letters, numbers, pseudo-text, "
            + "fake Korean glyphs, or readable UI. Keep them text-free: use blank surfaces or clear non-text "
            + "visuals such as simple icons, pictograms, or images. The assigned panel caption alone conveys "
            + "any essential written or digital information.";
    private static final List<String> PANEL_POSITIONS = List.of(
            "TOP LEFT",
            "TOP RIGHT",
            "BOTTOM LEFT",
            "BOTTOM RIGHT"
    );
    private static final List<String> STORY_ROLES = List.of(
            "SETUP",
            "ACTION",
            "ESCALATION",
            "RESOLUTION"
    );

    public String render(Storyboard storyboard) {
        List<String> lines = new ArrayList<>();
        CastNames castNames = CastNames.of(storyboard.cast());
        addStoryOverview(lines, storyboard, castNames);
        addScenePlan(lines, storyboard.scenePlan());
        addPanels(lines, storyboard.panels(), castNames);
        addFinalStoryCheck(lines, storyboard);
        addCanvasAndGridRules(lines);
        addFooterRules(lines, storyboard.title());
        return String.join("\n", lines);
    }

    private static void addScenePlan(List<String> lines, ScenePlan scenePlan) {
        if (scenePlan == null) {
            return;
        }
        lines.add("ENVIRONMENT FOR THIS STORY:");
        lines.add(scenePlan.environmentRule());
        lines.add("");
        lines.add("FOCAL COLOR SUGGESTIONS — NOT VISIBLE TEXT:");
        if (scenePlan.focalColors().isEmpty()) {
            lines.add("Do not introduce a colored prop; preserve the mostly black-and-white scene.");
        } else {
            scenePlan.focalColors().stream()
                    .map(DiaryImagePromptRenderer::renderFocalColor)
                    .forEach(lines::add);
        }
        lines.add("");
    }

    private static String renderFocalColor(FocalColor color) {
        String panelLabel = color.panelNumbers().size() == 1 ? "Panel " : "Panels ";
        String panelNumbers = color.panelNumbers().stream()
                .map(String::valueOf)
                .collect(Collectors.joining(", "));
        return "- %s%s: fill the entire visible %s of the existing %s with uniform opaque %s; "
                .formatted(panelLabel, panelNumbers, color.component(), color.prop(), color.colorHex())
                + "keep the same color in every appearance.";
    }

    private static void addStoryOverview(List<String> lines, Storyboard storyboard, CastNames castNames) {
        lines.add("SELECTED STORY: " + storyboard.title());
        lines.add("This selected-story line is internal metadata only. Never render it inside any panel.");
        lines.add("");
        lines.add("SOURCE AND ADAPTATION RULE:");
        lines.add("This four-panel story was adapted from one diary entry. Preserve this intentional "
                + "reveal order, cast, causal logic, meaning, and ending. Do not add another event, "
                + "character, story-world brand, or subplot. The fixed creator handle \""
                + CREATOR_HANDLE + "\" is required metadata outside the panel grid.");
        lines.add("");
        lines.add("CAST AND CONTINUITY:");
        if (storyboard.cast() == null) {
            lines.add(storyboard.castContinuity());
        } else {
            addCast(lines, storyboard.cast(), castNames);
        }
        lines.add("Use the same recognizable character designs in every panel where they recur.");
        lines.add("Preserve source-required clothing marks, accessories, logos, or brands explicitly "
                + "defined in CAST AND CONTINUITY. Render each only on its assigned character, never as "
                + "standalone background text, signage, or decoration.");
        lines.add("");
    }

    /**
     * 등장인물 구조가 있으면 서버가 확정한 외형을 같은 순서와 표현으로 적는다.
     * 이름은 식별용이며 그림 안의 글자가 되지 않도록 별도로 금지한다.
     */
    private static void addCast(List<String> lines, List<CastMember> cast, CastNames castNames) {
        if (cast.isEmpty()) {
            lines.add("- No person appears in this story. Do not draw any person.");
        } else {
            cast.forEach(member -> lines.add(renderCastMember(member, castNames)));
        }
        lines.add("Character names above are identifiers only. Never write any character name as text "
                + "in the image.");
        lines.add("Registered characters keep every trait defined above in every panel; only a listed outfit "
                + "in this story replaces the default outfit.");
        if (cast.stream().anyMatch(member -> member.hair() != null)) {
            lines.add("A character with a Hair line uses only that hairstyle and hair color, which fully replace "
                    + "the default reference hair. Never add the reference hair marks on top of, around, or "
                    + "behind that hairstyle. All other human-form construction rules still apply.");
        }
    }

    /** 머리는 화풍의 참조 머리를 대신하므로 다른 외형과 섞지 않고 별도 줄로 적는다. */
    private static String renderCastMember(CastMember member, CastNames castNames) {
        StringBuilder line = new StringBuilder("- ").append(castNames.nameOf(member.id()));
        line.append(member.registered() ? " (registered character): " : ": ");
        line.append(member.appearance() == null
                ? "no stated appearance; keep one simple consistent design."
                : sentence(member.appearance()));
        if (member.outfitToday() != null) {
            line.append(" Outfit in this story: ").append(sentence(member.outfitToday()));
        } else if (member.defaultOutfit() != null) {
            line.append(" Outfit: ").append(sentence(member.defaultOutfit()));
        }
        if (member.hair() != null) {
            line.append("\n  Hair: ").append(sentence(member.hair()))
                    .append(" This replaces the reference hair entirely; no reference hair marks.");
        }
        return line.toString();
    }

    private static String sentence(String text) {
        char last = text.charAt(text.length() - 1);
        return last == '.' || last == '!' || last == '?' ? text : text + ".";
    }

    private static void addPanels(List<String> lines, List<StoryPanel> panels, CastNames castNames) {
        for (int index = 0; index < panels.size(); index++) {
            addPanel(lines, panels.get(index), index, castNames);
            if (index < panels.size() - 1) {
                lines.add("");
            }
        }
    }

    private static void addPanel(List<String> lines, StoryPanel panel, int index, CastNames castNames) {
        addPanelScene(lines, panel, index, castNames);
        addPanelTextRules(lines, panel.caption());
    }

    private static void addPanelScene(List<String> lines, StoryPanel panel, int index, CastNames castNames) {
        lines.add(PANEL_HEADER_FORMAT.formatted(
                panel.panelNumber(),
                PANEL_POSITIONS.get(index),
                STORY_ROLES.get(index)
        ));
        lines.add("Scene: " + castNames.replaceIds(panel.scene()));
        lines.add("Characters and action: " + castNames.replaceIds(panel.characters()));
        if (castNames.enabled()) {
            lines.add("Visible cast: " + renderVisibleCast(panel, castNames));
        }
        lines.add("Visible emotion: " + castNames.replaceIds(panel.emotion()));
        lines.add("Sparse symbolic props: " + renderProps(panel.props()));
    }

    private static String renderVisibleCast(StoryPanel panel, CastNames castNames) {
        if (panel.castIds().isEmpty()) {
            return "none; draw no person in this panel.";
        }
        String names = panel.castIds().stream()
                .map(castId -> castNames.hasOwnHair(castId)
                        ? castNames.nameOf(castId) + " (own Hair, no reference hair marks)"
                        : castNames.nameOf(castId))
                .collect(Collectors.joining(", "));
        return names + " — draw each exactly as defined in CAST AND CONTINUITY.";
    }

    /**
     * 스토리보드의 등장인물 ID를 이미지 프롬프트용 이름으로 바꾼다.
     *
     * <p>{@code p1} 같은 ID가 그대로 남으면 모델이 그림 안에 글자로 그릴 수 있어 프롬프트에 남기지 않는다.
     * 같은 이름이 둘 이상이면 뒤 인물에 번호를 붙여 구분한다. 등장인물 구조가 없으면 문장을 바꾸지 않는다.
     */
    private record CastNames(Map<String, String> namesById, Set<String> ownHairIds) {

        private static final Pattern CAST_ID = Pattern.compile("\\bp[1-9][0-9]?\\b");

        static CastNames of(List<CastMember> cast) {
            if (cast == null) {
                return new CastNames(null, Set.of());
            }
            Map<String, String> namesById = new LinkedHashMap<>();
            Map<String, Integer> nameCounts = new HashMap<>();
            Set<String> ownHairIds = new HashSet<>();
            for (CastMember member : cast) {
                int count = nameCounts.merge(member.name(), 1, Integer::sum);
                namesById.put(member.id(), count == 1 ? member.name() : member.name() + " " + count);
                if (member.hair() != null) {
                    ownHairIds.add(member.id());
                }
            }
            return new CastNames(namesById, ownHairIds);
        }

        boolean hasOwnHair(String castId) {
            return ownHairIds.contains(castId);
        }

        boolean enabled() {
            return namesById != null;
        }

        String nameOf(String castId) {
            return namesById.get(castId);
        }

        String replaceIds(String text) {
            if (!enabled()) {
                return text;
            }
            return CAST_ID.matcher(text).replaceAll(match -> Matcher.quoteReplacement(
                    namesById.getOrDefault(match.group(), match.group())
            ));
        }
    }

    private static void addPanelTextRules(List<String> lines, String caption) {
        lines.add("Do not add unrequested readable text, labels, logos, brands, model names, or UI words "
                + "inside the scene. Preserve only source-required character marks, accessories, logos, "
                + "or brands explicitly assigned in CAST AND CONTINUITY.");
        lines.add(SCENE_OBJECT_TEXT_RULE);
        lines.add("Caption reads exactly: \"%s\"".formatted(caption));
        lines.add(CAPTION_POSITION_RULE);
        lines.add("This panel contains exactly one readable text block: its assigned caption.");
        lines.add("Never place the comic title, footer title, creator handle, or any text beginning with \"#\" "
                + "inside this panel.");
    }

    private static String renderProps(List<String> props) {
        if (props.isEmpty()) {
            return "No additional prop";
        }
        return String.join(", ", props);
    }

    private static void addFinalStoryCheck(List<String> lines, Storyboard storyboard) {
        lines.add("");
        lines.add("FINAL STORY CHECK:");
        lines.add("Exactly four equal 2x2 panels in top-left to bottom-right reading order. Follow "
                + "the storyboard's clear chronological cause-and-effect order.");
        lines.add("Render exactly six readable text blocks: one comic title, four panel captions, "
                + "and one creator handle.");
        lines.add("The four panel captions read exactly:");
        for (StoryPanel panel : storyboard.panels()) {
            lines.add("- \"" + panel.caption() + "\"");
        }
        lines.add("All four captions must appear at matching upper-left positions inside their assigned "
                + "panels. Never use bottom caption bands, external caption strips, or captions crossing "
                + "panel dividers.");
        lines.add("Do not render any other readable text, date, additional hashtag, unrequested logo, "
                + "signature, or footer label. Small source-required character marks or logos defined in "
                + "CAST AND CONTINUITY are visual identity details, not additional text blocks.");
        lines.add("All phones, screens, chats, documents, signs, clocks, and packaging must remain text-free: "
                + "blank or non-text visuals only, with no letters, numbers, pseudo-text, fake Korean glyphs, "
                + "or readable UI.");
        lines.add("Keep the ending faithful to the diary.");
    }

    private static void addCanvasAndGridRules(List<String> lines) {
        lines.add("");
        lines.add("FINAL CANVAS AND GRID LOCK — HIGHEST LAYOUT PRIORITY:");
        lines.add("Use a square 1:1 canvas with one flat pure-white background and a small plain outer margin.");
        lines.add("The four-panel grid occupies approximately 88–90% of the canvas height; the footer below it "
                + "occupies approximately 6–8%. Keep the area above the grid empty.");
        lines.add("Draw exactly one thin, slightly organic black outer border around the grid, exactly one "
                + "vertical separator, and exactly one horizontal separator, forming four equal panels.");
        lines.add("Do not add another border, subdivision, banner, title box, or footer box. Keep every panel's "
                + "characters, objects, motion marks, and caption fully inside that panel.");
    }

    private static void addFooterRules(List<String> lines, String title) {
        String visibleTitle = TITLE_PREFIX + title;
        lines.add("");
        lines.add("FINAL FOOTER LOCK — HIGHEST LAYOUT PRIORITY:");
        lines.add("Create one separate white footer band below the complete four-panel grid.");
        lines.add("The footer is outside every panel and outside the grid border.");
        lines.add("Render exactly these two footer text blocks on the same footer line:");
        lines.add("- left: \"" + visibleTitle + "\"");
        lines.add("- right: \"" + CREATOR_HANDLE + "\"");
        lines.add("Left-align the footer title with the grid's left edge and right-align the creator handle "
                + "with the grid's right edge.");
        lines.add("Never place either footer text inside Panel 1, Panel 2, Panel 3, or Panel 4.");
        lines.add("No footer character, including \"#\", \"@\", or \".\", may cross or touch the grid border.");
        lines.add("Do not render the footer title or creator handle above the grid.");
    }
}
