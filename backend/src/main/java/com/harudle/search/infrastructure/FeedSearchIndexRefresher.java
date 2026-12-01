package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.service.SearchIndexRefreshSignal;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * 주기마다 색인을 확인한다. 아직 색인이 없거나 문서가 바뀌었다는 표시가 있으면 통째로 다시 만든다.
 *
 * <p>색인은 이 주기 작업의 스레드 하나에서만 만든다. 두 빌드가 겹쳐 오래된 결과가 새 결과를 덮어쓰지 않게 하기 위해서다.
 * 다시 만들기가 실패하면 바뀜 표시를 되살려 다음 주기에 다시 시도한다.
 */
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

    @Scheduled(fixedDelayString = "${harudle.search.api.refresh-interval:10s}",
            scheduler = "searchIndexRefreshScheduler")
    public void refreshIfChanged() {
        boolean changed = signal.map(SearchIndexRefreshSignal::consume).orElse(false);
        if (ready.get() && !changed) {
            return;
        }
        try {
            rebuild();
        } catch (RuntimeException e) {
            signal.ifPresent(SearchIndexRefreshSignal::markDirty);
            throw e;
        }
    }

    public boolean ready() {
        return ready.get();
    }

    private void rebuild() {
        long started = System.nanoTime();
        List<SearchDocument> documents = loader.loadAll();
        index.index(documents);
        ready.set(true);
        log.info("event=search_index_rebuilt documents={} elapsedMs={}", documents.size(),
                (System.nanoTime() - started) / 1_000_000);
    }
}
