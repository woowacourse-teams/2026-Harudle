package com.harudle.search.infrastructure;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.harudle.search.infrastructure.JdbcFeedSearchQueue.Job;
import com.harudle.search.service.FeedSearchIndexer;
import com.harudle.search.service.FeedSearchIndexer.Action;
import com.harudle.search.service.SearchRetryPolicy;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class FeedSearchIndexingWorkerTest {

    private static final Instant NOW = Instant.parse("2026-12-01T00:00:00Z");

    @Mock private JdbcFeedSearchQueue queue;
    @Mock private FeedSearchIndexer indexer;
    private FeedSearchIndexingWorker worker;

    @BeforeEach
    void setUp() {
        SearchRetryPolicy policy = new SearchRetryPolicy(List.of(
                Duration.ofMinutes(1), Duration.ofMinutes(10), Duration.ofMinutes(30), Duration.ofHours(1)));
        worker = new FeedSearchIndexingWorker(queue, indexer, policy, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    @DisplayName("처리에 성공하면 완료로 표시한다")
    void marksDoneOnSuccess() {
        Job job = job(1);

        worker.handle(job);

        verify(queue).done(job, NOW);
    }

    @Test
    @DisplayName("첫 실패는 1분 뒤에 다시 하도록 되돌리고 원문 대신 분류 코드를 남긴다")
    void retriesAfterOneMinuteOnFirstFailure() {
        Job job = job(1);
        doThrow(new OpenAiSearchException("http_429")).when(indexer).process(job.feedId(), Action.INDEX);

        worker.handle(job);

        verify(queue).retry(job, NOW.plus(Duration.ofMinutes(1)), "openai_http_429", NOW);
        verify(queue, never()).done(any(), any());
    }

    @Test
    @DisplayName("다섯 번째 시도도 실패하면 FAILED로 남긴다")
    void failsAfterFifthAttempt() {
        Job job = job(5);
        doThrow(new IllegalStateException("down")).when(indexer).process(job.feedId(), Action.INDEX);

        worker.handle(job);

        verify(queue).fail(job, "IllegalStateException", NOW);
        verify(queue, never()).retry(any(), any(), anyString(), any());
    }

    private static Job job(int attempt) {
        return new Job(UUID.randomUUID(), UUID.randomUUID(), Action.INDEX, UUID.randomUUID(), attempt);
    }
}
