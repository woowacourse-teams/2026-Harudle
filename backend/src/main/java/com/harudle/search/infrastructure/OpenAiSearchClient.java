package com.harudle.search.infrastructure;

import com.harudle.generation.adapter.out.http.SingleAttemptHttpTransport;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.Objects;
import okhttp3.Call;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// 재시도는 워커가 한다. 실패에는 응답 본문과 키를 담지 않고 짧은 분류 코드만 남긴다.
public class OpenAiSearchClient {

    static final String RESPONSES_URL = "https://api.openai.com/v1/responses";
    static final String EMBEDDINGS_URL = "https://api.openai.com/v1/embeddings";
    private static final MediaType JSON = MediaType.get("application/json");

    private final Call.Factory calls;
    private final ObjectMapper mapper;
    private final String apiKey;

    public OpenAiSearchClient(Call.Factory calls, ObjectMapper mapper, String apiKey) {
        this.calls = Objects.requireNonNull(calls);
        this.mapper = Objects.requireNonNull(mapper);
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalArgumentException("검색 색인에는 OPENAI_API_KEY가 필요합니다.");
        }
        this.apiKey = apiKey;
    }

    // OkHttp는 연결 재시도를 꺼도 503과 Retry-After: 0을 받으면 같은 POST를 다시 보낸다. 생성 쪽과 같은 설정으로 막는다.
    public static OkHttpClient httpClient(Duration timeout) {
        return SingleAttemptHttpTransport.builder(timeout).build();
    }

    public JsonNode post(String url, Object body) {
        Request request = new Request.Builder()
                .url(url)
                .header("Authorization", "Bearer " + apiKey)
                .post(RequestBody.create(mapper.writeValueAsString(body), JSON))
                .build();
        try (Response response = calls.newCall(request).execute()) {
            if (!response.isSuccessful()) {
                throw new OpenAiSearchException("http_" + response.code());
            }
            return mapper.readTree(response.body().string());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Responses API 응답에서 모델이 쓴 글을 꺼낸다. 거절이나 글이 없으면 분류 코드로 실패를 알린다. */
    public static String outputText(JsonNode response) {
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
}
