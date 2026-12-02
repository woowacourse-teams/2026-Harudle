package com.harudle.generation.adapter.out.storyboard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.generation.adapter.out.gemini.GeminiStoryboardResponseSchema;
import com.harudle.generation.diary.domain.CastMember;
import com.harudle.generation.diary.domain.StoryPanel;
import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.domain.StoryboardCastException;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.StoryboardCastContext;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StoryboardCastResponseTest {

    private static final CastCandidate PROTAGONIST = new CastCandidate(
            "c1", "지우", "protagonist", List.of("나"),
            "chin-length straight bob with blunt bangs, round glasses", "striped tee"
    );
    private static final CastCandidate FRIEND = new CastCandidate(
            "c2", "민지", "friend", List.of("민지", "민지야"),
            "long wavy ponytail, freckles", null
    );

    private final JsonMapper mapper = JsonMapper.builder().build();
    private final SimpleMeterRegistry meterRegistry = new SimpleMeterRegistry();
    private final StoryboardJsonCodec codec = new StoryboardJsonCodec(mapper, new StoryboardResponseMapper(),
            meterRegistry);
    private final StoryboardGenerationRequest castRequest = new StoryboardGenerationRequest("일기", "프롬프트")
            .withCastContext(new StoryboardCastContext(List.of(PROTAGONIST, FRIEND)));

    @Test
    @DisplayName("등록 캐릭터의 이름과 외형은 응답이 아니라 후보 스냅샷에서 채운다")
    void fillRegisteredCastFromCandidate() {
        String json = castJson(
                castEntry("p1", "c1", "ignored label", "ignored appearance", "black interview suit"),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "convenience store clerk", "middle-aged man", "")
        );

        Storyboard storyboard = codec.decode(json, castRequest);

        assertThat(storyboard.cast()).containsExactly(
                new CastMember("p1", "지우", "c1",
                        "chin-length straight bob with blunt bangs, round glasses", "striped tee",
                        "black interview suit"),
                new CastMember("p2", "민지", "c2", "long wavy ponytail, freckles", null, null),
                new CastMember("p3", "convenience store clerk", null, "middle-aged man", null, null)
        );
        assertThat(storyboard.panels()).extracting(StoryPanel::castIds).containsExactly(
                List.of("p1"), List.of("p1", "p2"), List.of("p2", "p3"), List.of("p1", "p2")
        );
    }

    @Test
    @DisplayName("등장인물 연속성 문장은 확정된 등장인물로 서버가 만든다")
    void renderCastContinuityFromResolvedCast() {
        String json = castJson(
                castEntry("p1", "c1", "", "", "black interview suit"),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "convenience store clerk", "", "")
        );

        Storyboard storyboard = codec.decode(json, castRequest);

        assertThat(storyboard.castContinuity().lines()).containsExactly(
                "p1 — 지우 (protagonist): chin-length straight bob with blunt bangs, round glasses."
                        + " Default outfit: striped tee. Today's outfit: black interview suit.",
                "p2 — 민지 (friend): long wavy ponytail, freckles.",
                "p3 — convenience store clerk: no stated appearance."
        );
    }

    @Test
    @DisplayName("등록 캐릭터의 머리는 후보 스냅샷에서 채우고 연속성 문장에 별도로 적는다")
    void fillHairFromCandidate() {
        CastCandidate protagonistWithHair = new CastCandidate("c1", "지우", "protagonist", List.of("나"),
                "round glasses", "striped tee", "chin-length bob, dark brown");
        StoryboardGenerationRequest request = new StoryboardGenerationRequest("일기", "프롬프트")
                .withCastContext(new StoryboardCastContext(List.of(protagonistWithHair, FRIEND)));
        String json = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        );

        Storyboard storyboard = codec.decode(json, request);

        assertThat(storyboard.cast().getFirst().hair()).isEqualTo("chin-length bob, dark brown");
        assertThat(storyboard.cast().get(1).hair()).isNull();
        assertThat(storyboard.castContinuity().lines().findFirst().orElseThrow())
                .isEqualTo("p1 — 지우 (protagonist): round glasses. Hair: chin-length bob, dark brown. "
                        + "Default outfit: striped tee.");
    }

    @Test
    @DisplayName("등장인물이 없는 이야기는 빈 등장인물 목록과 고정 문장을 사용한다")
    void decodeEmptyCast() {
        String json = castJson(List.of(), List.of(List.of(), List.of(), List.of(), List.of()));

        Storyboard storyboard = codec.decode(json, castRequest);

        assertThat(storyboard.cast()).isEmpty();
        assertThat(storyboard.castContinuity()).isEqualTo("No person appears in this story.");
    }

    @Test
    @DisplayName("사람이 없는 패널의 빈 등장인물과 감정 문장은 고정 문장으로 채운다")
    void fillEmptyCharactersForPersonlessPanels() {
        String json = castJson(List.of(), List.of(List.of(), List.of(), List.of(), List.of()))
                .replace("\"characters\":\"p1 walks.\"", "\"characters\":\"\"")
                .replace("\"emotion\":\"Calm.\"", "\"emotion\":\" \"");

        Storyboard storyboard = codec.decode(json, castRequest);

        assertThat(storyboard.panels()).extracting(StoryPanel::characters)
                .containsOnly("No person is visible.");
        assertThat(storyboard.panels()).extracting(StoryPanel::emotion)
                .containsOnly("No character emotion; convey the mood through the scene.");
    }

    @Test
    @DisplayName("사람이 없는 패널에 작성된 문장은 그대로 유지한다")
    void keepWrittenTextForPersonlessPanels() {
        String json = castJson(List.of(), List.of(List.of(), List.of(), List.of(), List.of()))
                .replace("\"characters\":\"p1 walks.\"", "\"characters\":\"Only falling snow.\"");

        Storyboard storyboard = codec.decode(json, castRequest);

        assertThat(storyboard.panels()).extracting(StoryPanel::characters).containsOnly("Only falling snow.");
        assertThat(storyboard.panels()).extracting(StoryPanel::emotion).containsOnly("Calm.");
    }

    @Test
    @DisplayName("등장인물이 있는 패널의 빈 등장인물과 감정 문장은 거부한다")
    void rejectEmptyCharactersForPanelWithCast() {
        String castJson = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        );

        assertThatThrownBy(() -> codec.decode(
                castJson.replaceFirst("\"characters\":\"p1 walks.\"", "\"characters\":\" \""), castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물은 필수");
        assertThatThrownBy(() -> codec.decode(
                castJson.replaceFirst("\"emotion\":\"Calm.\"", "\"emotion\":\"\""), castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("감정은 필수");
    }

    @Test
    @DisplayName("기존 응답 형식의 빈 등장인물 문장은 그대로 거부한다")
    void keepRejectingEmptyCharactersInLegacyResponse() {
        String json = StoryboardTestFixtures.storyboardJson()
                .replace("\"characters\":\"The protagonist sits beside a colleague.\"", "\"characters\":\"\"");

        assertThatThrownBy(() -> codec.decode(json))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물은 필수");
    }

    @Test
    @DisplayName("후보에 없는 프로필 참조는 추측하지 않고 거부한다")
    void rejectUnknownProfileRef() {
        String json = castJson(
                castEntry("p1", "c9", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        );

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("후보에 없는 캐릭터 프로필 참조");
        assertThat(castRejections(StoryboardCastException.Reason.PROFILE_REF_UNKNOWN)).isEqualTo(1.0);
    }

    @Test
    @DisplayName("어느 컷에도 없는 인물은 기존 응답 처리 실패로 두고 고정된 원인만 지표에 남긴다")
    void countCastNotInPanel() {
        String json = castJson(
                List.of(castEntry("p1", "c1", "", "", ""), castEntry("p2", "", "clerk", "", "")),
                List.of(List.of("p1"), List.of("p1"), List.of(), List.of())
        );

        assertThat(castRejections(StoryboardCastException.Reason.CAST_NOT_IN_PANEL)).isZero();
        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .isInstanceOfSatisfying(StoryboardCastException.class, exception -> assertThat(exception.reason())
                        .isEqualTo(StoryboardCastException.Reason.CAST_NOT_IN_PANEL));
        assertThat(castRejections(StoryboardCastException.Reason.CAST_NOT_IN_PANEL)).isEqualTo(1.0);
        assertThat(castRejections(StoryboardCastException.Reason.PROFILE_REF_UNKNOWN)).isZero();
    }

    private double castRejections(StoryboardCastException.Reason reason) {
        return meterRegistry.get(StoryboardJsonCodec.CAST_REJECTION_METRIC)
                .tag("reason", reason.name())
                .counter()
                .count();
    }

    @Test
    @DisplayName("등록되지 않은 등장인물은 label이 필요하다")
    void rejectUnregisteredMemberWithoutLabel() {
        String json = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", " ", "tall man", "")
        );

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("label이 필수");
    }

    @Test
    @DisplayName("같은 등록 캐릭터를 두 등장인물에 연결하면 거부한다")
    void rejectDuplicateProfileRefs() {
        String json = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c1", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        );

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("같은 캐릭터 프로필");
    }

    @Test
    @DisplayName("패널이 등장인물 목록에 없는 ID를 가리키면 거부한다")
    void rejectUnknownPanelCastId() {
        String json = castJson(
                List.of(castEntry("p1", "c1", "", "", "")),
                List.of(List.of("p1"), List.of("p2"), List.of(), List.of())
        );

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물 목록에 있어야");
    }

    @Test
    @DisplayName("어느 패널에도 등장하지 않는 인물이 있으면 거부한다")
    void rejectCastMemberWithoutPanel() {
        String json = castJson(
                List.of(castEntry("p1", "c1", "", "", ""), castEntry("p2", "c2", "", "", "")),
                List.of(List.of("p1"), List.of("p1"), List.of(), List.of())
        );

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("최소 한 패널");
    }

    @Test
    @DisplayName("등장인물 구조 요청은 패널별 등장인물 ID가 빠진 응답을 스키마에서 거부한다")
    void rejectMissingCastIdsInCastSchema() {
        String json = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        ).replaceFirst(",\"cast_ids\":\\[\"p1\"]", "");

        assertThatThrownBy(() -> codec.decode(json, castRequest))
                .hasMessageContainingAll("Storyboard schema violation", "$.panels[0].cast_ids", "required");
    }

    @Test
    @DisplayName("두 응답 형식은 서로의 필드를 허용하지 않는다")
    void keepLegacyAndCastSchemasSeparate() {
        String castJson = castJson(
                castEntry("p1", "c1", "", "", ""),
                castEntry("p2", "c2", "", "", ""),
                castEntry("p3", "", "clerk", "", "")
        );
        String legacyJson = StoryboardTestFixtures.storyboardJson();
        StoryboardGenerationRequest legacyRequest = new StoryboardGenerationRequest("일기", "프롬프트");

        assertThatThrownBy(() -> codec.decode(castJson, legacyRequest))
                .hasMessageContaining("Storyboard schema violation");
        assertThatThrownBy(() -> codec.decode(legacyJson, castRequest))
                .hasMessageContaining("Storyboard schema violation");
        assertThat(codec.decode(legacyJson, legacyRequest).cast()).isNull();
    }

    @Test
    @DisplayName("요청에 등장인물 컨텍스트가 있을 때만 등장인물 구조 스키마를 선택한다")
    void selectSchemaByRequest() {
        StoryboardGenerationRequest legacyRequest = new StoryboardGenerationRequest("일기", "프롬프트");

        assertThat(StoryboardResponseSchema.schemaFor(legacyRequest)).isSameAs(StoryboardResponseSchema.schema());
        assertThat(StoryboardResponseSchema.schemaFor(castRequest)).isSameAs(StoryboardResponseSchema.castSchema());
        assertThat(GeminiStoryboardResponseSchema.schemaFor(castRequest))
                .isSameAs(GeminiStoryboardResponseSchema.castSchema());
        assertThat(codec.schemaJson(castRequest)).contains("\"cast\"", "\"cast_ids\"")
                .doesNotContain("cast_continuity", "propertyOrdering");
        assertThat(codec.schemaJson(legacyRequest)).contains("cast_continuity").doesNotContain("cast_ids");
    }

    @Test
    @DisplayName("Gemini 등장인물 스키마는 등장인물을 패널보다 먼저 작성하도록 순서를 지정한다")
    @SuppressWarnings("unchecked")
    void orderCastBeforePanelsForGemini() {
        Map<String, Object> schema = GeminiStoryboardResponseSchema.castSchema();

        assertThat((List<String>) schema.get("propertyOrdering"))
                .containsExactly("title", "cast", "panels", "visual_plan");
        Map<String, Object> panelItems = (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>)
                schema.get("properties")).get("panels")).get("items");
        assertThat((List<String>) panelItems.get("propertyOrdering"))
                .containsSubsequence("characters", "cast_ids", "emotion");
    }

    @Test
    @DisplayName("공유 등장인물 스키마는 변경할 수 없다")
    @SuppressWarnings("unchecked")
    void keepCastSchemaImmutable() {
        Map<String, Object> schema = StoryboardResponseSchema.castSchema();
        Map<String, Object> properties = (Map<String, Object>) schema.get("properties");

        assertThatThrownBy(() -> properties.remove("cast")).isInstanceOf(UnsupportedOperationException.class);
        assertThat(mapper.valueToTree(schema).path("properties").path("cast").path("maxItems").asInt())
                .isEqualTo(8);
    }

    private String castJson(String first, String second, String third) {
        return castJson(
                List.of(first, second, third),
                List.of(List.of("p1"), List.of("p1", "p2"), List.of("p2", "p3"), List.of("p1", "p2"))
        );
    }

    private String castJson(List<String> castEntries, List<List<String>> panelCastIds) {
        List<String> roles = List.of("setup", "action", "escalation", "resolution");
        List<String> captions = List.of("면접 가는 길", "민지랑 마주침", "편의점 들름", "결국 지각");
        StringBuilder panels = new StringBuilder();
        for (int index = 0; index < 4; index++) {
            if (index > 0) {
                panels.append(',');
            }
            panels.append("""
                    {"panel_number":%d,"story_role":"%s","caption":"%s","scene":"A street scene.",\
                    "characters":"p1 walks.","cast_ids":%s,"emotion":"Calm.","props":[]}"""
                    .formatted(index + 1, roles.get(index), captions.get(index),
                            toJsonArray(panelCastIds.get(index))));
        }
        return """
                {"title":"면접 날","cast":[%s],"panels":[%s],\
                "visual_plan":{"environment_rule":"Keep the same street.","focal_colors":[]}}"""
                .formatted(String.join(",", castEntries), panels);
    }

    private String castEntry(String id, String profile, String label, String appearance, String outfitToday) {
        return """
                {"id":"%s","profile":"%s","label":"%s","appearance":"%s","outfit_today":"%s"}"""
                .formatted(id, profile, label, appearance, outfitToday);
    }

    private String toJsonArray(List<String> values) {
        return values.stream().map(value -> "\"" + value + "\"").toList().toString().replace(" ", "");
    }
}
