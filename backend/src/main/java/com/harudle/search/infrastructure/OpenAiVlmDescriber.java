package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.service.port.FeedImage;
import com.harudle.search.service.port.ImageDescriber;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// 지시문과 스키마는 search-lab v1(해시 84debe304259)을 글자 그대로 옮긴 것이다. 평가한 결과와 같으려면 바꾸지 않는다.
public class OpenAiVlmDescriber implements ImageDescriber {

    static final String PROMPT_RESOURCE = "/search/vlm-v1-prompt.txt";
    static final String SCHEMA_RESOURCE = "/search/vlm-v1-schema.json";
    private static final Map<String, Integer> LIMITS = Map.of(
            "objects", 10, "actions", 5, "aliases", 6, "feelings", 3, "situations", 3, "mood", 3);

    private final OpenAiSearchClient client;
    private final ObjectMapper mapper;
    private final String model;
    private final String prompt;
    private final JsonNode schema;
    private final String promptHash;

    public OpenAiVlmDescriber(OpenAiSearchClient client, ObjectMapper mapper, String model) {
        this.client = client;
        this.mapper = mapper;
        this.model = model;
        this.prompt = resource(PROMPT_RESOURCE);
        String schemaText = resource(SCHEMA_RESOURCE);
        this.schema = mapper.readTree(schemaText);
        this.promptHash = sha256(prompt + "\n" + schemaText).substring(0, 12);
    }

    @Override
    public DescribedImage describe(FeedImage image) {
        String dataUrl = "data:" + image.mediaType() + ";base64," + Base64.getEncoder().encodeToString(image.bytes());
        Map<String, Object> body = Map.of(
                "model", model,
                "input", List.of(Map.of("role", "user", "content", List.of(
                        Map.of("type", "input_text", "text", prompt),
                        Map.of("type", "input_image", "image_url", dataUrl, "detail", "high")))),
                "text", Map.of("format", Map.of(
                        "type", "json_schema", "name", "harudle_vlm_v1", "schema", schema, "strict", true)));
        JsonNode response = client.post(OpenAiSearchClient.RESPONSES_URL, body);
        return new DescribedImage(parse(outputText(response)), response.path("model").asString(model), promptHash);
    }

    String promptHash() {
        return promptHash;
    }

    VlmDescription parse(String json) {
        JsonNode out = mapper.readTree(json);
        String scene = out.path("scene").asString("").strip();
        return new VlmDescription(list(out, "objects"), List.of(), list(out, "actions"), scene,
                list(out, "mood"), list(out, "aliases"), list(out, "feelings"), list(out, "situations"));
    }

    private static String outputText(JsonNode response) {
        for (JsonNode item : response.path("output")) {
            if (!"message".equals(item.path("type").asString(""))) {
                continue;
            }
            for (JsonNode content : item.path("content")) {
                String type = content.path("type").asString("");
                if ("refusal".equals(type)) {
                    throw new OpenAiSearchException("refusal");
                }
                if ("output_text".equals(type)) {
                    return content.path("text").asString();
                }
            }
        }
        throw new OpenAiSearchException("no_output_text");
    }

    private static List<String> list(JsonNode out, String field) {
        return StreamSupport.stream(out.path(field).spliterator(), false)
                .map(node -> node.asString("").strip())
                .filter(value -> !value.isEmpty())
                .limit(LIMITS.get(field))
                .toList();
    }

    private static String resource(String path) {
        try (InputStream in = OpenAiVlmDescriber.class.getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("리소스가 없습니다: " + path);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String sha256(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
