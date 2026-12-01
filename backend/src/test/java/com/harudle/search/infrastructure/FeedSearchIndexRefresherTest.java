package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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

    private static final VlmDescription EMPTY_VLM = new VlmDescription(List.of(), List.of(), List.of(), "",
            List.of(), List.of(), List.of(), List.of());

    private final JdbcSearchDocumentLoader loader = mock(JdbcSearchDocumentLoader.class);
    private final SearchIndexRefreshSignal signal = new SearchIndexRefreshSignal();
    private final LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(Map.of(IndexField.CAPTION, 1f));
    private FeedSearchIndexRefresher refresher;

    @BeforeEach
    void setUp() {
        when(loader.loadAll()).thenReturn(List.of(document("feed-1", "우산을 챙겼다")));
        refresher = new FeedSearchIndexRefresher(loader, index, Optional.of(signal));
    }

    @Test
    @DisplayName("첫 주기에 바뀜 표시가 없어도 색인을 만들어 검색할 수 있게 한다")
    void buildsOnFirstRun() {
        assertThat(refresher.ready()).isFalse();

        refresher.refreshIfChanged();

        assertThat(refresher.ready()).isTrue();
        assertThat(index.search("우산", 10)).hasSize(1);
    }

    @Test
    @DisplayName("색인을 만든 뒤에는 바뀌었다는 표시가 있을 때만 다시 만든다")
    void rebuildsOnlyWhenMarked() {
        refresher.refreshIfChanged();

        refresher.refreshIfChanged();
        signal.markDirty();
        refresher.refreshIfChanged();
        refresher.refreshIfChanged();

        verify(loader, times(2)).loadAll();
    }

    @Test
    @DisplayName("다시 만들기가 실패하면 바뀜 표시를 되살려 다음 주기에 다시 만든다")
    void retriesOnNextRunWhenRebuildFails() {
        refresher.refreshIfChanged();
        when(loader.loadAll())
                .thenThrow(new IllegalStateException("db down"))
                .thenReturn(List.of(document("feed-1", "우산을 챙겼다"), document("feed-2", "케이크를 먹었다")));
        signal.markDirty();

        assertThatThrownBy(refresher::refreshIfChanged).isInstanceOf(IllegalStateException.class);
        assertThat(index.search("케이크", 10)).isEmpty();

        refresher.refreshIfChanged();

        assertThat(index.search("케이크", 10)).hasSize(1);
    }

    @Test
    @DisplayName("첫 색인이 실패해도 바뀜 표시 없이 다음 주기에 다시 만들어 준비된다")
    void retriesFirstBuildWithoutSignal() {
        FeedSearchIndexRefresher withoutSignal = new FeedSearchIndexRefresher(loader, index, Optional.empty());
        when(loader.loadAll())
                .thenThrow(new IllegalStateException("db down"))
                .thenReturn(List.of(document("feed-1", "우산을 챙겼다")));

        assertThatThrownBy(withoutSignal::refreshIfChanged).isInstanceOf(IllegalStateException.class);
        assertThat(withoutSignal.ready()).isFalse();

        withoutSignal.refreshIfChanged();

        assertThat(withoutSignal.ready()).isTrue();
        assertThat(index.search("우산", 10)).hasSize(1);
    }

    private static SearchDocument document(String feedId, String caption) {
        return new SearchDocument(feedId, "제목", List.of(caption), EMPTY_VLM);
    }
}
