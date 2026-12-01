package com.harudle.search.config;

import com.harudle.generation.diary.service.port.ImageStorage;
import com.harudle.search.infrastructure.FeedSearchIndexingWorker;
import com.harudle.search.infrastructure.ImageStorageFeedImageReader;
import com.harudle.search.infrastructure.JdbcFeedSearchDocumentStore;
import com.harudle.search.infrastructure.JdbcFeedSearchQueue;
import com.harudle.search.infrastructure.OpenAiSearchClient;
import com.harudle.search.infrastructure.OpenAiTextEmbedder;
import com.harudle.search.infrastructure.OpenAiVlmDescriber;
import com.harudle.search.service.FeedSearchIndexer;
import com.harudle.search.service.SearchIndexRefreshSignal;
import com.harudle.search.service.SearchRetryPolicy;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(prefix = "harudle.search.indexing", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(SearchIndexingProperties.class)
public class SearchIndexingConfiguration {

    @Bean
    public SearchIndexRefreshSignal searchIndexRefreshSignal() {
        return new SearchIndexRefreshSignal();
    }

    @Bean
    public OpenAiSearchClient openAiSearchClient(SearchIndexingProperties properties, ObjectMapper mapper) {
        return new OpenAiSearchClient(OpenAiSearchClient.httpClient(properties.requestTimeout()), mapper,
                properties.apiKey());
    }

    @Bean
    public FeedSearchIndexer feedSearchIndexer(JdbcTemplate jdbc, ObjectMapper mapper, ImageStorage imageStorage,
            OpenAiSearchClient client, SearchIndexingProperties properties, SearchIndexRefreshSignal refresh) {
        return new FeedSearchIndexer(
                new JdbcFeedSearchDocumentStore(jdbc, mapper),
                new ImageStorageFeedImageReader(imageStorage),
                new OpenAiVlmDescriber(client, mapper, properties.vlmModel()),
                new OpenAiTextEmbedder(client, properties.embeddingModel()),
                refresh);
    }

    @Bean
    public FeedSearchIndexingWorker feedSearchIndexingWorker(JdbcTemplate jdbc, FeedSearchIndexer indexer,
            SearchIndexingProperties properties, @Qualifier("serviceClock") Clock clock) {
        return new FeedSearchIndexingWorker(new JdbcFeedSearchQueue(jdbc, properties.lockTimeout()), indexer,
                new SearchRetryPolicy(properties.retryDelays()), clock);
    }

    // 외부 AI 호출이 길어도 일기 생성과 다른 예약 작업을 막지 않도록 전용 스레드 하나를 쓴다.
    @Bean(destroyMethod = "shutdown")
    public ThreadPoolTaskScheduler searchIndexingScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("search-indexing-");
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        return scheduler;
    }
}
