package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

class OpenAiEmpathyRerankerTest {

    private final ObjectMapper mapper = JsonMapper.builder().build();
    private final OpenAiSearchClient client = mock(OpenAiSearchClient.class);
    private final OpenAiEmpathyReranker reranker = new OpenAiEmpathyReranker(client, mapper, "gpt-6-luna");

    @Test
    @DisplayName("만화 글을 번호 붙여 한 요청으로 보내고, 넣은 순서대로 점수를 받는다")
    @SuppressWarnings("unchecked")
    void sendsOneRequestAndReadsScores() {
        when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(response("{\"scores\":[7,0]}")));

        List<Integer> scores = reranker.score("쉬고 싶다", List.of("제목: a", "제목: b"));

        assertThat(scores).containsExactly(7, 0);
        ArgumentCaptor<Object> body = ArgumentCaptor.forClass(Object.class);
        verify(client).post(eq(OpenAiSearchClient.RESPONSES_URL), body.capture());
        Map<String, Object> sent = (Map<String, Object>) body.getValue();
        assertThat(sent.get("model")).isEqualTo("gpt-6-luna");
        assertThat(sent.get("reasoning")).isEqualTo(Map.of("effort", "none"));
        assertThat(sent.get("store")).isEqualTo(false);
        assertThat(mapper.writeValueAsString(sent)).contains("검색어: 쉬고 싶다\\n\\n만화 2개\\n\\n[만화 1]\\n제목: a\\n\\n[만화 2]\\n제목: b");
    }

    @Test
    @DisplayName("점수 개수가 만화 수와 다르면 실패로 알린다")
    void failsOnScoreCountMismatch() {
        when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(response("{\"scores\":[7]}")));

        assertThatThrownBy(() -> reranker.score("쉬고 싶다", List.of("a", "b")))
                .isInstanceOf(OpenAiSearchException.class)
                .hasMessage("score_count_mismatch");
    }

    @Test
    @DisplayName("모델이 JSON이 아닌 글을 쓰면 실패로 알린다")
    void failsOnInvalidJson() {
        for (String output : List.of("", "점수를 못 매겼습니다")) {
            when(client.post(eq(OpenAiSearchClient.RESPONSES_URL), any())).thenReturn(mapper.readTree(response(output)));

            assertThatThrownBy(() -> reranker.score("쉬고 싶다", List.of("a")))
                    .isInstanceOf(OpenAiSearchException.class)
                    .hasMessage("invalid_json");
        }
    }

    @Test
    @DisplayName("지시문 리소스는 search-lab 재정렬 지시문을 그대로 옮긴 것이다")
    void loadsSearchLabPrompt() throws Exception {
        String prompt;
        try (var in = OpenAiEmpathyReranker.class.getResourceAsStream(OpenAiEmpathyReranker.PROMPT_RESOURCE)) {
            prompt = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
        // 기대값은 search-lab rerank/fast_list_prompt.json 의 prompt 글자만의 sha256 앞 12자리다 (그 파일의 hash는 모델, effort, 스키마도 넣어 따로 셈).
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(prompt.getBytes(StandardCharsets.UTF_8))).substring(0, 12);
        assertThat(prompt).startsWith("하루들은 사람들이 하루를 네 컷 만화로 남기는 서비스입니다.");
        assertThat(hash).isEqualTo(PROMPT_SHA256_12);
    }

    private static final String PROMPT_SHA256_12 = "6de57a3f004d";

    private String response(String outputText) {
        return mapper.writeValueAsString(Map.of("model", "gpt-6-luna", "output", List.of(Map.of(
                "type", "message", "content", List.of(Map.of("type", "output_text", "text", outputText))))));
    }
}
