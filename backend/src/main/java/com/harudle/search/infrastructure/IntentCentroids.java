package com.harudle.search.infrastructure;

import com.harudle.search.domain.IntentRouter;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 의도 갈림길의 평균 벡터 파일(search-lab scripts/export_service_assets.py가 만듦)을 읽는다.
 * 질의 임베딩 모델이 파일을 만든 모델과 다르면 벡터를 비교할 수 없으므로 서버를 시작하지 않는다.
 */
public final class IntentCentroids {

    static final String RESOURCE = "/search/intent-centroids-v1.json";

    private IntentCentroids() {
    }

    /** threshold가 null이면 파일에 적힌 문턱값(search-lab router/policy.json)을 쓴다. */
    public static IntentRouter load(ObjectMapper mapper, String embeddingModel, @Nullable Double threshold) {
        JsonNode root;
        try (InputStream in = IntentCentroids.class.getResourceAsStream(RESOURCE)) {
            if (in == null) {
                throw new IllegalStateException("리소스가 없습니다: " + RESOURCE);
            }
            root = mapper.readTree(in);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        String model = root.path("embeddingModel").asString("");
        if (!model.equals(embeddingModel)) {
            throw new IllegalStateException("의도 갈림길 벡터는 " + model + "로 만들었는데 질의 임베딩 모델은 " + embeddingModel + "입니다.");
        }
        double cut = threshold != null ? threshold : root.path("threshold").asDouble(Double.NaN);
        if (Double.isNaN(cut)) {
            throw new IllegalStateException("의도 갈림길 문턱값이 없습니다.");
        }
        return new IntentRouter(floats(root.path("empathy")), floats(root.path("other")), cut);
    }

    private static float[] floats(JsonNode array) {
        float[] out = new float[array.size()];
        for (int i = 0; i < out.length; i++) {
            out[i] = (float) array.get(i).asDouble();
        }
        return out;
    }
}
