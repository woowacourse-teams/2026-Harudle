package com.harudle.search.config;

import com.harudle.search.infrastructure.FeedSearchIndexRefresher;
import com.harudle.search.infrastructure.IndexField;
import com.harudle.search.infrastructure.JdbcSearchDocumentLoader;
import com.harudle.search.infrastructure.LuceneFeedSearchIndex;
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

    @Bean(destroyMethod = "shutdown")
    public ThreadPoolTaskScheduler searchIndexRefreshScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("search-index-refresh-");
        return scheduler;
    }
}
