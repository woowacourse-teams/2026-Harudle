package com.harudle.search.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "harudle.search.api")
public record SearchApiProperties(
        boolean enabled,
        String fieldWeights,
        int rrfK,
        Duration refreshInterval,
        String apiKey,
        String embeddingModel,
        Duration queryEmbeddingTimeout
) {
}
