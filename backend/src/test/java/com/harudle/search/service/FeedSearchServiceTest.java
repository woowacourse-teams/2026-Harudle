package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.feed.service.FeedListService;
import com.harudle.feed.service.dto.FeedPageResult;
import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.service.exception.SearchUnavailableException;
import com.harudle.search.service.port.TextEmbedder;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FeedSearchServiceTest {

    private static final UUID A = UUID.randomUUID();
    private static final UUID B = UUID.randomUUID();
    private static final UUID C = UUID.randomUUID();
    private static final float[] VECTOR = {0.1f, 0.2f};

    private final FeedSearchIndex index = mock(FeedSearchIndex.class);
    private final TextEmbedder embedder = mock(TextEmbedder.class);
    private final FeedListService feeds = mock(FeedListService.class);

    @Test
    @DisplayName("BM25와 벡터 검색 결과를 RRF로 합친 순서대로 피드를 읽는다")
    void fusesLexicalAndVectorResults() {
        when(index.search("쉬고 싶다", FeedSearchService.CANDIDATES)).thenReturn(hits(A, B));
        when(embedder.embed("쉬고 싶다")).thenReturn(new EmbeddedText(VECTOR, "text-embedding-3-small"));
        when(index.searchByVector(VECTOR, FeedSearchService.CANDIDATES)).thenReturn(hits(B, C));
        when(feeds.getByIds(null, List.of(B, A, C), 20)).thenReturn(new FeedPageResult(List.of(), null, false));

        service(true).search(null, "  쉬고 싶다 ", 20);

        verify(feeds).getByIds(null, List.of(B, A, C), 20);
    }

    @Test
    @DisplayName("공감 재정렬이 켜져 있으면 RRF 결과를 재정렬한 순서대로 피드를 읽는다")
    void appliesEmpathyRerankingWhenEnabled() {
        when(index.search("쉬고 싶다", FeedSearchService.CANDIDATES)).thenReturn(hits(A, B));
        when(embedder.embed("쉬고 싶다")).thenReturn(new EmbeddedText(VECTOR, "text-embedding-3-small"));
        when(index.searchByVector(VECTOR, FeedSearchService.CANDIDATES)).thenReturn(hits(B, C));
        EmpathyReranking empathy = mock(EmpathyReranking.class);
        when(empathy.apply(eq("쉬고 싶다"), eq(VECTOR), anyList()))
                .thenReturn(new EmpathyReranking.Outcome(hits(C, B, A), true, true, 5));
        when(feeds.getByIds(null, List.of(C, B, A), 20)).thenReturn(new FeedPageResult(List.of(), null, false));

        new FeedSearchService(index, () -> true, embedder, feeds, 60, Optional.of(empathy)).search(null, "쉬고 싶다", 20);

        verify(feeds).getByIds(null, List.of(C, B, A), 20);
    }

    @Test
    @DisplayName("질의 임베딩이 실패하면 공감 재정렬 없이 BM25 결과만으로 찾는다")
    void skipsEmpathyRerankingWithoutVector() {
        when(index.search("쉬고 싶다", FeedSearchService.CANDIDATES)).thenReturn(hits(A, B));
        when(embedder.embed(anyString())).thenThrow(new IllegalStateException("timeout"));
        EmpathyReranking empathy = mock(EmpathyReranking.class);
        when(feeds.getByIds(null, List.of(A, B), 10)).thenReturn(new FeedPageResult(List.of(), null, false));

        new FeedSearchService(index, () -> true, embedder, feeds, 60, Optional.of(empathy)).search(null, "쉬고 싶다", 10);

        verify(feeds).getByIds(null, List.of(A, B), 10);
        verifyNoInteractions(empathy);
    }

    @Test
    @DisplayName("질의 임베딩이 실패하면 BM25 결과만으로 찾는다")
    void fallsBackToLexicalWhenEmbeddingFails() {
        when(index.search("우산", FeedSearchService.CANDIDATES)).thenReturn(hits(A, B));
        when(embedder.embed(anyString())).thenThrow(new IllegalStateException("timeout"));
        when(feeds.getByIds(null, List.of(A, B), 10)).thenReturn(new FeedPageResult(List.of(), null, false));

        service(true).search(null, "우산", 10);

        verify(feeds).getByIds(eq(null), eq(List.of(A, B)), eq(10));
    }

    @Test
    @DisplayName("색인이 준비되지 않았으면 검색할 수 없다")
    void rejectsWhileIndexIsBuilding() {
        assertThatThrownBy(() -> service(false).search(null, "우산", 10))
                .isInstanceOf(SearchUnavailableException.class);
        verifyNoInteractions(index, embedder, feeds);
    }

    @Test
    @DisplayName("빈 질의나 50자를 넘는 질의는 거절한다")
    void rejectsBlankOrLongQuery() {
        assertThatThrownBy(() -> service(true).search(null, "   ", 10)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service(true).search(null, "가".repeat(51), 10))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(index);
    }

    private FeedSearchService service(boolean ready) {
        return new FeedSearchService(index, () -> ready, embedder, feeds, 60, Optional.empty());
    }

    private static List<SearchHit> hits(UUID... ids) {
        return Arrays.stream(ids).map(id -> new SearchHit(id.toString(), 1f)).toList();
    }
}
