package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.harudle.search.service.port.FeedImage;
import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

class OpenAiVlmDescriberTest {

    private final ObjectMapper mapper = JsonMapper.builder().build();
    private final OpenAiSearchClient client = mock(OpenAiSearchClient.class);
    private final OpenAiVlmDescriber describer = new OpenAiVlmDescriber(client, mapper, "gpt-6-luna");

    @Test
    @DisplayName("응답의 JSON 칸을 VLM 설명으로 바꾸고 칸마다 개수 상한으로 자른다")
    void parsesOutputAndAppliesLimits() {
        String output = """
                {"objects":["a","b","c","d","e","f","g","h","i","j","k"],"actions":[" 걷기 "],
                 "scene":" 장면 ","aliases":[],"feelings":["기쁨"],"situations":["출근 중"],"mood":["차분함",""]}
                """;
        when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(response(output)));

        DescribedImage described = describer.describe(new FeedImage(new byte[] {1}, "image/webp"));

        assertThat(described.description().objects()).hasSize(10);
        assertThat(described.description().actions()).containsExactly("걷기");
        assertThat(described.description().scene()).isEqualTo("장면");
        assertThat(described.description().moods()).containsExactly("차분함");
        assertThat(described.description().places()).isEmpty();
        assertThat(described.model()).isEqualTo("gpt-6-luna");
        assertThat(described.promptHash()).hasSize(12);
    }

    @Test
    @DisplayName("응답을 OpenAI에 저장하지 않도록 store를 끄고 보낸다")
    @SuppressWarnings("unchecked")
    void sendsStoreFalse() {
        String output = """
                {"objects":[],"actions":[],"scene":"장면","aliases":[],"feelings":[],"situations":[],"mood":[]}
                """;
        when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(response(output)));

        describer.describe(new FeedImage(new byte[] {1}, "image/webp"));

        ArgumentCaptor<Object> body = ArgumentCaptor.forClass(Object.class);
        verify(client).post(eq(OpenAiSearchClient.RESPONSES_URL), body.capture());
        assertThat(((Map<String, Object>) body.getValue()).get("store")).isEqualTo(false);
    }

    @Test
    @DisplayName("모델이 거절하면 분류 코드로 실패를 알린다")
    void failsOnRefusal() {
        String refusal = """
                {"model":"gpt-6-luna","output":[{"type":"message","content":[{"type":"refusal","refusal":"no"}]}]}
                """;
        when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(refusal));

        assertThatThrownBy(() -> describer.describe(new FeedImage(new byte[] {1}, "image/webp")))
                .isInstanceOf(OpenAiSearchException.class)
                .hasMessage("refusal");
    }

    @Test
    @DisplayName("지시문 리소스는 search-lab v1 지시문을 그대로 옮긴 것이다")
    void loadsSearchLabV1Prompt() throws Exception {
        String prompt;
        try (var in = OpenAiVlmDescriber.class.getResourceAsStream(OpenAiVlmDescriber.PROMPT_RESOURCE)) {
            prompt = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }

        assertThat(prompt).startsWith("하루들의 네 컷 만화 한 장을 봅니다.")
                .contains("- aliases:", "- feelings:", "- situations:")
                .doesNotEndWith("\n");
        assertThat(describer.promptHash()).matches("[0-9a-f]{12}");
    }

    private String response(String outputText) {
        return mapper.writeValueAsString(Map.of("model", "gpt-6-luna", "output", List.of(Map.of(
                "type", "message", "content", List.of(Map.of("type", "output_text", "text", outputText))))));
    }
}
