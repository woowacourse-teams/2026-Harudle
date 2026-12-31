package com.harudle.generation.diary.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class StoryboardTest {

    @Test
    @DisplayName("정해진 이야기 흐름을 가진 네 개의 패널로 스토리보드를 생성한다")
    void createStoryboard() {
        List<StoryPanel> panels = new ArrayList<>(validPanels());

        Storyboard storyboard = new Storyboard(
                " 친구와 보낸 하루 ",
                " 같은 주인공이 모든 패널에 등장한다. ",
                panels
        );
        panels.clear();

        assertThat(storyboard.title()).isEqualTo("친구와 보낸 하루");
        assertThat(storyboard.castContinuity()).isEqualTo("같은 주인공이 모든 패널에 등장한다.");
        assertThat(storyboard.panels()).hasSize(4);
        assertThatThrownBy(() -> storyboard.panels().clear())
                .isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    @DisplayName("패널이 정확히 네 개가 아니면 스토리보드를 생성할 수 없다")
    void rejectInvalidPanelCount() {
        assertThatThrownBy(() -> new Storyboard(
                "제목",
                "등장인물 연속성",
                validPanels().subList(0, 3)
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("정확히 4개");
    }

    @Test
    @DisplayName("패널 번호가 순서대로 배치되지 않으면 스토리보드를 생성할 수 없다")
    void rejectInvalidPanelNumberOrder() {
        List<StoryPanel> panels = new ArrayList<>(validPanels());
        panels.set(0, createPanel(2, "첫 번째 캡션"));

        assertThatThrownBy(() -> new Storyboard("제목", "등장인물 연속성", panels))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("패널 번호");
    }

    @Test
    @DisplayName("패널 캡션이 중복되면 스토리보드를 생성할 수 없다")
    void rejectDuplicateCaptions() {
        List<StoryPanel> panels = new ArrayList<>(validPanels());
        panels.set(3, createPanel(4, "첫 번째 캡션"));

        assertThatThrownBy(() -> new Storyboard("제목", "등장인물 연속성", panels))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("서로 달라야");
    }

    @Test
    @DisplayName("제목이 100자를 초과하면 스토리보드를 생성할 수 없다")
    void rejectLongTitle() {
        assertThatThrownBy(() -> new Storyboard(
                "가".repeat(101),
                "등장인물 연속성",
                validPanels()
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("100자");
    }

    @Test
    @DisplayName("색상 계획이 없는 과거 스토리보드 JSON도 읽는다")
    void readLegacyStoryboardWithoutScenePlan() throws Exception {
        JsonMapper jsonMapper = JsonMapper.builder().build();
        ObjectNode json = jsonMapper.valueToTree(new Storyboard("제목", "등장인물 연속성", validPanels()));
        json.remove("scenePlan");

        Storyboard storyboard = jsonMapper.treeToValue(json, Storyboard.class);

        assertThat(storyboard.scenePlan()).isNull();
        assertThat(storyboard.panels()).hasSize(4);
    }

    @Test
    @DisplayName("색상 계획이 가리키는 소품은 등장하는 모든 패널과 일치해야 한다")
    void rejectColorTargetWithMissingPanel() {
        ScenePlan scenePlan = new ScenePlan(
                "Keep the same place.",
                List.of(new FocalColor("소품 2", "표지", "#A99BE8", List.of(1)))
        );

        assertThatThrownBy(() -> new Storyboard("제목", "등장인물 연속성", validPanels(), scenePlan))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("props와 일치");
    }

    @Test
    @DisplayName("색상 계획은 색 대상이 없어도 배경 연속성을 담을 수 있다")
    void allowScenePlanWithoutFocalColors() {
        ScenePlan scenePlan = new ScenePlan("Keep the same place.", List.of());

        Storyboard storyboard = new Storyboard("제목", "등장인물 연속성", validPanels(), scenePlan);

        assertThat(storyboard.scenePlan()).isEqualTo(scenePlan);
    }

    @Test
    @DisplayName("색상 계획은 스토리보드 JSON에 함께 저장되고 다시 읽힌다")
    void roundTripStoryboardWithScenePlan() throws Exception {
        JsonMapper jsonMapper = JsonMapper.builder().build();
        ScenePlan scenePlan = new ScenePlan(
                "Keep the same place.",
                List.of(new FocalColor("소품 2", "표지", "#A99BE8", List.of(2)))
        );
        Storyboard original = new Storyboard("제목", "등장인물 연속성", validPanels(), scenePlan);

        Storyboard restored = jsonMapper.readValue(jsonMapper.writeValueAsString(original), Storyboard.class);

        assertThat(restored).isEqualTo(original);
    }

    @Test
    @DisplayName("등장인물 목록과 패널별 등장인물 ID로 스토리보드를 생성한다")
    void createStoryboardWithCast() {
        List<CastMember> cast = new ArrayList<>(List.of(registeredMember("p1", "c1"), unregisteredMember("p2")));

        Storyboard storyboard = storyboardWithCast(cast, panelsWithCastIds(
                List.of("p1"), List.of("p1", "p2"), List.of("p2"), List.of()
        ));
        cast.clear();

        assertThat(storyboard.cast()).extracting(CastMember::id).containsExactly("p1", "p2");
        assertThat(storyboard.panels().get(1).castIds()).containsExactly("p1", "p2");
        assertThatThrownBy(() -> storyboard.cast().clear())
                .isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    @DisplayName("등장인물이 없는 이야기는 빈 등장인물 목록으로 생성한다")
    void createStoryboardWithEmptyCast() {
        Storyboard storyboard = storyboardWithCast(List.of(), validPanels());

        assertThat(storyboard.cast()).isEmpty();
    }

    @Test
    @DisplayName("등장인물 목록이 없는 스토리보드의 패널은 등장인물 ID를 가질 수 없다")
    void rejectPanelCastIdsWithoutCast() {
        List<StoryPanel> panels = panelsWithCastIds(List.of("p1"), List.of(), List.of(), List.of());

        assertThatThrownBy(() -> new Storyboard("제목", "등장인물 연속성", panels, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물 목록 없이");
    }

    @Test
    @DisplayName("등장인물 ID가 중복되면 스토리보드를 생성할 수 없다")
    void rejectDuplicateCastIds() {
        List<CastMember> cast = List.of(registeredMember("p1", "c1"), unregisteredMember("p1"));

        assertThatThrownBy(() -> storyboardWithCast(cast, allPanelsWith("p1")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ID는 중복");
    }

    @Test
    @DisplayName("같은 캐릭터 프로필을 두 등장인물에 연결할 수 없다")
    void rejectDuplicateProfileRefs() {
        List<CastMember> cast = List.of(registeredMember("p1", "c1"), registeredMember("p2", "c1"));
        List<StoryPanel> panels = panelsWithCastIds(List.of("p1"), List.of("p2"), List.of(), List.of());

        assertThatThrownBy(() -> storyboardWithCast(cast, panels))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("같은 캐릭터 프로필");
    }

    @Test
    @DisplayName("미등록 인물끼리는 프로필 참조가 없어도 함께 등장할 수 있다")
    void allowMultipleUnregisteredMembers() {
        List<CastMember> cast = List.of(unregisteredMember("p1"), unregisteredMember("p2"));
        List<StoryPanel> panels = panelsWithCastIds(List.of("p1"), List.of("p2"), List.of(), List.of());

        assertThat(storyboardWithCast(cast, panels).cast()).hasSize(2);
    }

    @Test
    @DisplayName("패널이 등장인물 목록에 없는 ID를 가리키면 스토리보드를 생성할 수 없다")
    void rejectUnknownPanelCastId() {
        List<StoryPanel> panels = panelsWithCastIds(List.of("p1"), List.of("p9"), List.of(), List.of());

        assertThatThrownBy(() -> storyboardWithCast(List.of(registeredMember("p1", "c1")), panels))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물 목록에 있어야");
    }

    @Test
    @DisplayName("어느 패널에도 등장하지 않는 인물이 있으면 스토리보드를 생성할 수 없다")
    void rejectCastMemberWithoutPanel() {
        List<CastMember> cast = List.of(registeredMember("p1", "c1"), unregisteredMember("p2"));

        assertThatThrownBy(() -> storyboardWithCast(cast, allPanelsWith("p1")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("최소 한 패널");
    }

    @Test
    @DisplayName("등장인물은 최대 8명까지 지정할 수 있다")
    void rejectTooManyCastMembers() {
        List<CastMember> cast = IntStream.rangeClosed(1, 9)
                .mapToObj(index -> unregisteredMember("p" + index))
                .toList();

        assertThatThrownBy(() -> storyboardWithCast(cast, validPanels()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("최대 8명");
    }

    @Test
    @DisplayName("등장인물 목록에 null을 포함할 수 없다")
    void rejectNullCastMember() {
        List<CastMember> cast = new ArrayList<>();
        cast.add(null);

        assertThatThrownBy(() -> storyboardWithCast(cast, validPanels()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("null");
    }

    @Test
    @DisplayName("등장인물 구조가 없는 과거 스토리보드 JSON도 읽는다")
    void readLegacyStoryboardWithoutCast() throws Exception {
        JsonMapper jsonMapper = JsonMapper.builder().build();
        String legacyJson = """
                {
                  "title": "제목",
                  "castContinuity": "등장인물 연속성",
                  "panels": [
                    {"panelNumber": 1, "caption": "첫 번째 캡션", "scene": "장면 1", "characters": "등장인물 1",
                     "emotion": "감정 1", "props": ["소품 1"]},
                    {"panelNumber": 2, "caption": "두 번째 캡션", "scene": "장면 2", "characters": "등장인물 2",
                     "emotion": "감정 2", "props": ["소품 2"]},
                    {"panelNumber": 3, "caption": "세 번째 캡션", "scene": "장면 3", "characters": "등장인물 3",
                     "emotion": "감정 3", "props": ["소품 3"]},
                    {"panelNumber": 4, "caption": "네 번째 캡션", "scene": "장면 4", "characters": "등장인물 4",
                     "emotion": "감정 4", "props": ["소품 4"]}
                  ],
                  "scenePlan": null
                }
                """;

        Storyboard storyboard = jsonMapper.readValue(legacyJson, Storyboard.class);

        assertThat(storyboard.cast()).isNull();
        assertThat(storyboard.panels()).allSatisfy(panel -> assertThat(panel.castIds()).isEmpty());
        assertThat(storyboard).isEqualTo(new Storyboard("제목", "등장인물 연속성", validPanels()));
    }

    @Test
    @DisplayName("등장인물 구조는 스토리보드 JSON에 함께 저장되고 다시 읽힌다")
    void roundTripStoryboardWithCast() throws Exception {
        JsonMapper jsonMapper = JsonMapper.builder().build();
        Storyboard original = storyboardWithCast(
                List.of(registeredMember("p1", "c1"), unregisteredMember("p2")),
                panelsWithCastIds(List.of("p1"), List.of("p1", "p2"), List.of("p1"), List.of("p1"))
        );

        String json = jsonMapper.writeValueAsString(original);
        Storyboard restored = jsonMapper.readValue(json, Storyboard.class);

        assertThat(restored).isEqualTo(original);
        assertThat(jsonMapper.readTree(json).get("cast").get(0).has("registered")).isFalse();
    }

    private Storyboard storyboardWithCast(List<CastMember> cast, List<StoryPanel> panels) {
        return new Storyboard("제목", "등장인물 연속성", panels, null, cast);
    }

    private CastMember registeredMember(String id, String profileRef) {
        return new CastMember(id, "민지", profileRef, "chin-length bob, round glasses", "striped tee", null);
    }

    private CastMember unregisteredMember(String id) {
        return new CastMember(id, "clerk " + id, null, "middle-aged man", null, null);
    }

    private List<StoryPanel> allPanelsWith(String castId) {
        List<String> castIds = List.of(castId);
        return panelsWithCastIds(castIds, castIds, castIds, castIds);
    }

    private List<StoryPanel> panelsWithCastIds(
            List<String> first,
            List<String> second,
            List<String> third,
            List<String> fourth
    ) {
        List<List<String>> castIds = List.of(first, second, third, fourth);
        List<String> captions = List.of("첫 번째 캡션", "두 번째 캡션", "세 번째 캡션", "네 번째 캡션");
        List<StoryPanel> panels = new ArrayList<>();
        for (int index = 0; index < 4; index++) {
            int panelNumber = index + 1;
            panels.add(new StoryPanel(
                    panelNumber,
                    captions.get(index),
                    "장면 " + panelNumber,
                    "등장인물 " + panelNumber,
                    "감정 " + panelNumber,
                    List.of("소품 " + panelNumber),
                    castIds.get(index)
            ));
        }
        return panels;
    }

    private List<StoryPanel> validPanels() {
        return List.of(
                createPanel(1, "첫 번째 캡션"),
                createPanel(2, "두 번째 캡션"),
                createPanel(3, "세 번째 캡션"),
                createPanel(4, "네 번째 캡션")
        );
    }

    private StoryPanel createPanel(int panelNumber, String caption) {
        return new StoryPanel(
                panelNumber,
                caption,
                "장면 " + panelNumber,
                "등장인물 " + panelNumber,
                "감정 " + panelNumber,
                List.of("소품 " + panelNumber)
        );
    }
}
