package com.harudle.search.infrastructure;

import com.harudle.search.infrastructure.JdbcFeedSearchQueue.Job;
import com.harudle.search.service.FeedSearchIndexer;
import com.harudle.search.service.SearchRetryPolicy;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;

public class FeedSearchIndexingWorker {

    private static final Logger log = LoggerFactory.getLogger(FeedSearchIndexingWorker.class);

    private final JdbcFeedSearchQueue queue;
    private final FeedSearchIndexer indexer;
    private final SearchRetryPolicy retryPolicy;
    private final Clock clock;

    public FeedSearchIndexingWorker(JdbcFeedSearchQueue queue, FeedSearchIndexer indexer,
            SearchRetryPolicy retryPolicy, Clock clock) {
        this.queue = queue;
        this.indexer = indexer;
        this.retryPolicy = retryPolicy;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${harudle.search.indexing.poll-interval:5s}",
            scheduler = "searchIndexingScheduler")
    public void poll() {
        Optional<Job> job = queue.claim(clock.instant());

        while (job.isPresent()) {
            handle(job.get());
            job = queue.claim(clock.instant());
        }
    }

    void handle(Job job) {
        try {
            indexer.process(job.feedId(), job.action());
            queue.done(job, clock.instant());
        } catch (RuntimeException e) {
            failed(job, errorCode(e));
        }
    }

    private void failed(Job job, String errorCode) {
        Instant now = clock.instant();
        Optional<Duration> delay = retryPolicy.delayAfter(job.attemptCount());
        if (delay.isPresent()) {
            queue.retry(job, now.plus(delay.get()), errorCode, now);
            log.warn("event=search_indexing_retry feedId={} action={} attempt={} errorCode={}",
                    job.feedId(), job.action(), job.attemptCount(), errorCode);
            return;
        }
        queue.fail(job, errorCode, now);
        log.error("event=search_indexing_failed feedId={} action={} attempt={} errorCode={}",
                job.feedId(), job.action(), job.attemptCount(), errorCode);
    }

    private static String errorCode(RuntimeException e) {
        if (e instanceof OpenAiSearchException openAi) {
            return "openai_" + openAi.code();
        }
        return e.getClass().getSimpleName();
    }
}
