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
    // 스레드가 하나라서 같은 피드의 일감이 차례로 처리되고, 마지막 일감이 피드의 마지막 상태를 반영한다.
    // 워커를 늘리면(스레드 수, 서버 수) 공개 확인과 저장 사이에 삭제나 숨김이 끼어 지운 피드의 문서가 다시 생길 수 있다.
    // 그때는 저장 직전에 피드 행을 잠그고 공개 상태를 다시 확인해야 한다.
    @Bean(destroyMethod = "shutdown")
    public ThreadPoolTaskScheduler searchIndexingScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("search-indexing-");
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        return scheduler;
    }
}
