package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.service.SearchIndexRefreshSignal;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;

/** 서버가 준비되면 색인을 만들고, 문서가 바뀌었다는 표시가 있으면 주기마다 한 번 모아서 통째로 다시 만든다. */
public class FeedSearchIndexRefresher {

    private static final Logger log = LoggerFactory.getLogger(FeedSearchIndexRefresher.class);

    private final JdbcSearchDocumentLoader loader;
    private final LuceneFeedSearchIndex index;
    private final Optional<SearchIndexRefreshSignal> signal;
    private final AtomicBoolean ready = new AtomicBoolean(false);

    public FeedSearchIndexRefresher(JdbcSearchDocumentLoader loader, LuceneFeedSearchIndex index,
            Optional<SearchIndexRefreshSignal> signal) {
        this.loader = loader;
        this.index = index;
        this.signal = signal;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void buildOnStartup() {
        rebuild();
    }

    @Scheduled(fixedDelayString = "${harudle.search.api.refresh-interval:10s}",
            scheduler = "searchIndexRefreshScheduler")
    public void refreshIfChanged() {
        if (signal.map(SearchIndexRefreshSignal::consume).orElse(false)) {
            rebuild();
        }
    }

    public boolean ready() {
        return ready.get();
    }

    void rebuild() {
        long started = System.nanoTime();
        List<SearchDocument> documents = loader.loadAll();
        index.index(documents);
        ready.set(true);
        log.info("event=search_index_rebuilt documents={} elapsedMs={}", documents.size(),
                (System.nanoTime() - started) / 1_000_000);
    }
}
