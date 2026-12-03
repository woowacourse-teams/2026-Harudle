package com.harudle.search.infrastructure;

import com.harudle.search.service.port.EmpathyReranker;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// 지시문과 스키마는 search-lab rerank_fast.py list 방식(해시 edd543554e6b)을 글자 그대로 옮긴 것이다.
// 생각하는 양(reasoning effort)은 none이다. 기본값에서는 추론 토큰이 수백 개 나와 2초 안에 끝나지 않았다.
public class OpenAiEmpathyReranker implements EmpathyReranker {

    static final String PROMPT_RESOURCE = "/search/empathy-rerank-v1-prompt.txt";
    static final String SCHEMA_RESOURCE = "/search/empathy-rerank-v1-schema.json";
    static final String SCHEMA_NAME = "harudle_rerank_empathy_fast_list";

    private final OpenAiSearchClient client;
    private final ObjectMapper mapper;
    private final String model;
    private final String prompt;
    private final JsonNode schema;

    public OpenAiEmpathyReranker(OpenAiSearchClient client, ObjectMapper mapper, String model) {
        this.client = client;
        this.mapper = mapper;
        this.model = model;
        this.prompt = resource(PROMPT_RESOURCE);
        this.schema = mapper.readTree(resource(SCHEMA_RESOURCE));
    }

    @Override
    public List<Integer> score(String query, List<String> documents) {
        // 응답을 ID로 다시 읽지 않으므로 OpenAI에 응답을 저장하지 않게 한다.
        Map<String, Object> body = Map.of(
                "model", model,
                "store", false,
                "reasoning", Map.of("effort", "none"),
                "input", List.of(Map.of("role", "user", "content", List.of(
                        Map.of("type", "input_text", "text", prompt),
                        Map.of("type", "input_text", "text", userText(query, documents))))),
                "text", Map.of("format", Map.of(
                        "type", "json_schema", "name", SCHEMA_NAME, "schema", schema, "strict", true)));
        JsonNode response = client.post(OpenAiSearchClient.RESPONSES_URL, body);
        JsonNode out;
        try {
            out = mapper.readTree(OpenAiSearchClient.outputText(response));
        } catch (JacksonException e) {
            throw new OpenAiSearchException("invalid_json");
        }
        // 빈 글은 예외 없이 빈 노드로 읽히므로 객체인지 따로 본다. search-lab에서 22번 중 1번 이런 답이 왔다.
        if (out == null || !out.isObject()) {
            throw new OpenAiSearchException("invalid_json");
        }
        JsonNode scores = out.path("scores");
        if (!scores.isArray() || scores.size() != documents.size()) {
            throw new OpenAiSearchException("score_count_mismatch");
        }
        List<Integer> result = new ArrayList<>(scores.size());
        scores.forEach(node -> result.add(node.asInt()));
        return result;
    }

    // search-lab score_list의 사용자 글과 같은 모양이다.
    static String userText(String query, List<String> documents) {
        String body = IntStream.range(0, documents.size())
                .mapToObj(i -> "[만화 " + (i + 1) + "]\n" + documents.get(i))
                .collect(Collectors.joining("\n\n"));
        return "검색어: " + query + "\n\n만화 " + documents.size() + "개\n\n" + body;
    }

    private static String resource(String path) {
        try (InputStream in = OpenAiEmpathyReranker.class.getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("리소스가 없습니다: " + path);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
