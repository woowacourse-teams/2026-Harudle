package com.harudle.generation.adapter.out.gemini;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.generation.diary.domain.CastMember;
import com.harudle.generation.diary.domain.StoryPanel;
import com.harudle.generation.diary.domain.Storyboard;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DiaryImagePromptRendererCastTest {

    private static final CastMember JIWOO = new CastMember(
            "p1", "지우", "c1", "chin-length straight bob with blunt bangs, round glasses", "striped tee",
            "black interview suit"
    );
    private static final CastMember MINJI = new CastMember(
            "p2", "민지", "c2", "long wavy ponytail, freckles", "denim jacket", null
    );
    private static final CastMember CLERK = new CastMember("p3", "convenience store clerk", null, null, null, null);

    private final DiaryImagePromptRenderer renderer = new DiaryImagePromptRenderer();

    @Test
    @DisplayName("등장인물 구조가 있으면 확정된 외형을 같은 형식으로 CAST 블록에 적는다")
    void renderCastBlockFromResolvedCast() {
        String prompt = renderer.render(storyboard(List.of(JIWOO, MINJI, CLERK)));

        assertThat(prompt).contains("""
                CAST AND CONTINUITY:
                - 지우 (registered character): chin-length straight bob with blunt bangs, round glasses. \
                Outfit in this story: black interview suit.
                - 민지 (registered character): long wavy ponytail, freckles. Outfit: denim jacket.
                - convenience store clerk: no stated appearance; keep one simple consistent design.
                Character names above are identifiers only. Never write any character name as text in the image.
                Registered characters keep every trait defined above in every panel; only a listed outfit \
                in this story replaces the default outfit.
                Use the same recognizable character designs in every panel where they recur.""");
        assertThat(prompt).doesNotContain("castContinuity text");
    }

    @Test
    @DisplayName("등록 캐릭터의 머리는 별도 줄로 적고 참조 머리를 대신한다고 패널마다 다시 지정한다")
    void renderHairSeparately() {
        CastMember jiwooWithHair = new CastMember("p1", "지우", "c1", "round black-rimmed glasses",
                "striped tee", null, "chin-length bob with blunt bangs, dark brown");
        CastMember minjiWithoutHair = new CastMember("p2", "민지", "c2", "small red beret", null, null);

        String prompt = renderer.render(storyboard(List.of(jiwooWithHair, minjiWithoutHair, CLERK)));

        assertThat(prompt).contains("""
                - 지우 (registered character): round black-rimmed glasses. Outfit: striped tee.
                  Hair: chin-length bob with blunt bangs, dark brown. \
                This replaces the reference hair entirely; no reference hair marks.
                - 민지 (registered character): small red beret.""");
        assertThat(prompt).contains("A character with a Hair line uses only that hairstyle and hair color, which "
                + "fully replace the default reference hair. Never add the reference hair marks on top of, around, "
                + "or behind that hairstyle. All other human-form construction rules still apply.");
        assertThat(prompt).contains("Visible cast: 지우 (own Hair, no reference hair marks), 민지 — ")
                .contains("Visible cast: 민지, convenience store clerk — ");
    }

    @Test
    @DisplayName("패널 문장의 등장인물 ID를 이름으로 바꾸고 패널마다 등장인물을 다시 지정한다")
    void replaceCastIdsAndAnchorEachPanel() {
        String prompt = renderer.render(storyboard(List.of(JIWOO, MINJI, CLERK)));

        assertThat(prompt).contains("""
                Panel 2 — TOP RIGHT — ACTION:
                Scene: 지우 meets 민지 at the station.
                Characters and action: 지우 waves while 민지 runs over.
                Visible cast: 지우, 민지 — draw each exactly as defined in CAST AND CONTINUITY.
                Visible emotion: 민지 looks surprised.""");
        assertThat(prompt).contains("""
                Characters and action: Nobody is around.
                Visible cast: none; draw no person in this panel.""");
        assertThat(prompt).doesNotContainPattern("\\bp[1-9]\\b");
    }

    @Test
    @DisplayName("등장인물 목록에 없는 ID 형태의 단어와 다른 단어의 일부는 바꾸지 않는다")
    void replaceOnlyKnownStandaloneIds() {
        List<StoryPanel> panels = new ArrayList<>(panels());
        panels.set(3, new StoryPanel(4, "결국 지각", "A clock shows p9 and app1.", "p1 sighs.", "p1 is tired.",
                List.of(), List.of("p1")));
        Storyboard storyboard = new Storyboard("면접 날", "unused", panels, null, List.of(JIWOO, MINJI, CLERK));

        String prompt = renderer.render(storyboard);

        assertThat(prompt).contains("Scene: A clock shows p9 and app1.", "Characters and action: 지우 sighs.");
    }

    @Test
    @DisplayName("같은 이름의 인물은 번호를 붙여 구분한다")
    void disambiguateDuplicateNames() {
        CastMember firstClerk = new CastMember("p1", "clerk", null, "tall man", null, null);
        CastMember secondClerk = new CastMember("p2", "clerk", null, "short woman", null, null);
        List<StoryPanel> panels = List.of(
                panel(1, "첫 번째", "p1 greets p2.", List.of("p1", "p2")),
                panel(2, "두 번째", "p1 waits.", List.of("p1")),
                panel(3, "세 번째", "p2 waits.", List.of("p2")),
                panel(4, "네 번째", "Nobody is around.", List.of())
        );

        String prompt = renderer.render(new Storyboard("제목", "unused", panels, null,
                List.of(firstClerk, secondClerk)));

        assertThat(prompt).contains("- clerk: tall man.", "- clerk 2: short woman.",
                "Characters and action: clerk greets clerk 2.", "Visible cast: clerk, clerk 2 — ")
                .doesNotContain("Hair", "reference hair");
    }

    @Test
    @DisplayName("등장인물이 없는 이야기는 사람을 그리지 않도록 명시한다")
    void renderEmptyCast() {
        List<StoryPanel> panels = List.of(
                panel(1, "첫 번째", "An empty room.", List.of()),
                panel(2, "두 번째", "Rain falls.", List.of()),
                panel(3, "세 번째", "A cat-shaped cloud.", List.of()),
                panel(4, "네 번째", "Sunset.", List.of())
        );

        String prompt = renderer.render(new Storyboard("제목", "unused", panels, null, List.of()));

        assertThat(prompt).contains("- No person appears in this story. Do not draw any person.");
    }

    @Test
    @DisplayName("등장인물 구조가 없는 스토리보드는 기존 프롬프트를 그대로 만든다")
    void keepLegacyPrompt() {
        List<StoryPanel> legacyPanels = List.of(
                legacyPanel(1, "첫 번째"), legacyPanel(2, "두 번째"), legacyPanel(3, "세 번째"), legacyPanel(4, "네 번째")
        );
        Storyboard legacy = new Storyboard("제목", "The protagonist p1 wears a red cap.", legacyPanels);

        String prompt = renderer.render(legacy);

        assertThat(prompt).contains("CAST AND CONTINUITY:\nThe protagonist p1 wears a red cap.\n"
                        + "Use the same recognizable character designs in every panel where they recur.",
                "Characters and action: p1 walks.\nVisible emotion: calm")
                .doesNotContain("Visible cast:", "Character names above are identifiers only.");
    }

    private Storyboard storyboard(List<CastMember> cast) {
        return new Storyboard("면접 날", "castContinuity text", panels(), null, cast);
    }

    private List<StoryPanel> panels() {
        return List.of(
                new StoryPanel(1, "면접 가는 길", "p1 leaves home.", "p1 rushes out.", "p1 is nervous.",
                        List.of(), List.of("p1")),
                new StoryPanel(2, "민지랑 마주침", "p1 meets p2 at the station.", "p1 waves while p2 runs over.",
                        "p2 looks surprised.", List.of(), List.of("p1", "p2")),
                new StoryPanel(3, "편의점 들름", "p2 buys snacks from p3.", "p3 hands p2 a bag.", "Both smile.",
                        List.of(), List.of("p2", "p3")),
                new StoryPanel(4, "결국 지각", "An empty interview hallway.", "Nobody is around.", "Quiet.",
                        List.of(), List.of())
        );
    }

    private StoryPanel panel(int number, String caption, String characters, List<String> castIds) {
        return new StoryPanel(number, caption, "A scene.", characters, "calm", List.of(), castIds);
    }

    private StoryPanel legacyPanel(int number, String caption) {
        return new StoryPanel(number, caption, "A scene.", "p1 walks.", "calm", List.of());
    }
}
