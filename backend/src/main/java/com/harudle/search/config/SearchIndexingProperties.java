package com.harudle.search.config;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "harudle.search.indexing")
public record SearchIndexingProperties(
        boolean enabled,
        Duration pollInterval,
        Duration lockTimeout,
        List<Duration> retryDelays,
        String apiKey,
        String vlmModel,
        String embeddingModel,
        Duration requestTimeout
) {
}
