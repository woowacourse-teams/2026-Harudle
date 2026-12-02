package com.harudle.search.config;

import java.time.Duration;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "harudle.search.api")
public record SearchApiProperties(
        boolean enabled,
        String fieldWeights,
        int rrfK,
        Duration refreshInterval,
        String apiKey,
        String embeddingModel,
        Duration queryEmbeddingTimeout,
        @Nullable Empathy empathy
) {

    /**
     * 공감 질의만 LLM으로 다시 줄 세우기. 기본은 꺼짐이다. 켜면 검색할 때 질의와 위 50개 피드 글(제목, 대사, 그림 설명)이 OpenAI로 간다.
     * threshold를 비우면 의도 갈림길 파일에 적힌 값을 쓴다.
     */
    public record Empathy(boolean enabled, @Nullable Double threshold, String rerankModel, Duration rerankTimeout) {
    }

    public boolean empathyEnabled() {
        return empathy != null && empathy.enabled();
    }
}
