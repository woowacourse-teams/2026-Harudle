package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.search.domain.IntentRouter;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

class IntentCentroidsTest {

    private final ObjectMapper mapper = JsonMapper.builder().build();

    @Test
    @DisplayName("평균 벡터 파일을 읽어 질의 임베딩과 같은 길이의 갈림길을 만든다")
    void loadsCentroids() {
        IntentRouter router = IntentCentroids.load(mapper, "text-embedding-3-small", null);

        float[] query = new float[1536];
        query[0] = 1;
        assertThat(router.margin(query)).isBetween(-1.0, 1.0);
    }

    @Test
    @DisplayName("질의 임베딩 모델이 파일을 만든 모델과 다르면 시작하지 않는다")
    void rejectsDifferentEmbeddingModel() {
        assertThatThrownBy(() -> IntentCentroids.load(mapper, "text-embedding-3-large", null))
                .isInstanceOf(IllegalStateException.class);
    }
}
