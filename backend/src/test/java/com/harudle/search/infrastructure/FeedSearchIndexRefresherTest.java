package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.service.SearchIndexRefreshSignal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FeedSearchIndexRefresherTest {

    private final JdbcSearchDocumentLoader loader = mock(JdbcSearchDocumentLoader.class);
    private final SearchIndexRefreshSignal signal = new SearchIndexRefreshSignal();
    private final LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(Map.of(IndexField.CAPTION, 1f));
    private FeedSearchIndexRefresher refresher;

    @BeforeEach
    void setUp() {
        VlmDescription vlm = new VlmDescription(List.of(), List.of(), List.of(), "", List.of(), List.of(), List.of(),
                List.of());
        when(loader.loadAll()).thenReturn(List.of(new SearchDocument("feed-1", "제목", List.of("우산을 챙겼다"), vlm)));
        refresher = new FeedSearchIndexRefresher(loader, index, Optional.of(signal));
    }

    @Test
    @DisplayName("서버가 준비되면 색인을 만들어 검색할 수 있게 한다")
    void buildsOnStartup() {
        assertThat(refresher.ready()).isFalse();

        refresher.buildOnStartup();

        assertThat(refresher.ready()).isTrue();
        assertThat(index.search("우산", 10)).hasSize(1);
    }

    @Test
    @DisplayName("바뀌었다는 표시가 있을 때만 다시 만든다")
    void rebuildsOnlyWhenMarked() {
        refresher.buildOnStartup();

        refresher.refreshIfChanged();
        signal.markDirty();
        refresher.refreshIfChanged();
        refresher.refreshIfChanged();

        verify(loader, times(2)).loadAll();
    }
}
