package com.harudle.search.config;

import com.harudle.feed.service.FeedListService;
import com.harudle.search.infrastructure.FeedSearchIndexRefresher;
import com.harudle.search.infrastructure.IntentCentroids;
import com.harudle.search.infrastructure.IndexField;
import com.harudle.search.infrastructure.JdbcSearchDocumentLoader;
import com.harudle.search.infrastructure.LuceneFeedSearchIndex;
import com.harudle.search.infrastructure.OpenAiEmpathyReranker;
import com.harudle.search.infrastructure.OpenAiSearchClient;
import com.harudle.search.infrastructure.OpenAiTextEmbedder;
import com.harudle.search.service.EmpathyReranking;
import com.harudle.search.service.FeedSearchService;
import com.harudle.search.service.SearchIndexRefreshSignal;
import java.util.Optional;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import tools.jackson.databind.ObjectMapper;

// 검색 API를 켤 때만 색인을 메모리에 둔다. 기존 피드를 넣는 동안(색인 워커만 켠 상태)에는 메모리를 쓰지 않는다.
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(prefix = "harudle.search.api", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(SearchApiProperties.class)
public class SearchIndexConfiguration {

    @Bean
    public LuceneFeedSearchIndex luceneFeedSearchIndex(SearchApiProperties properties) {
        return new LuceneFeedSearchIndex(IndexField.parseWeights(properties.fieldWeights()));
    }

    @Bean
    public FeedSearchIndexRefresher feedSearchIndexRefresher(JdbcTemplate jdbc, ObjectMapper mapper,
            LuceneFeedSearchIndex index, ObjectProvider<SearchIndexRefreshSignal> signal) {
        return new FeedSearchIndexRefresher(new JdbcSearchDocumentLoader(jdbc, mapper), index,
                Optional.ofNullable(signal.getIfAvailable()));
    }

    // 질의 임베딩은 사용자가 기다리는 동안 부르므로 짧은 제한 시간을 따로 둔다. 넘기면 BM25 결과만 준다.
    @Bean
    public FeedSearchService feedSearchService(LuceneFeedSearchIndex index, FeedSearchIndexRefresher refresher,
            FeedListService feeds, SearchApiProperties properties, ObjectMapper mapper) {
        OpenAiSearchClient client = new OpenAiSearchClient(
                OpenAiSearchClient.httpClient(properties.queryEmbeddingTimeout()), mapper, properties.apiKey());
        return new FeedSearchService(index, refresher::ready, new OpenAiTextEmbedder(client, properties.embeddingModel()),
                feeds, properties.rrfK(), empathyReranking(index, properties, mapper));
    }

    // 재정렬은 질의 임베딩보다 오래 걸리므로(약 2초) 시간 제한을 따로 둔다. 넘기면 RRF 순서를 그대로 쓴다.
    private static Optional<EmpathyReranking> empathyReranking(LuceneFeedSearchIndex index, SearchApiProperties properties,
            ObjectMapper mapper) {
        if (!properties.empathyEnabled()) {
            return Optional.empty();
        }
        SearchApiProperties.Empathy empathy = properties.empathy();
        OpenAiSearchClient client = new OpenAiSearchClient(
                OpenAiSearchClient.httpClient(empathy.rerankTimeout()), mapper, properties.apiKey());
        return Optional.of(new EmpathyReranking(
                IntentCentroids.load(mapper, properties.embeddingModel(), empathy.threshold()),
                new OpenAiEmpathyReranker(client, mapper, empathy.rerankModel()), index));
    }

    @Bean(destroyMethod = "shutdown")
    public ThreadPoolTaskScheduler searchIndexRefreshScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("search-index-refresh-");
        return scheduler;
    }
}
