package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.domain.SearchHit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LuceneFeedSearchIndexTest {

    private static final SearchDocument COFFEE = document("coffee", "월요일 아침",
            List.of("커피를 마셨다", "졸음이 쏟아진다"), List.of("노트북"), List.of("랩탑"));
    private static final SearchDocument UMBRELLA = document("umbrella", "비 오는 날",
            List.of("우산을 챙겼다", "출근길이 길다"), List.of("우산"), List.of());

    @Test
    @DisplayName("조사가 붙은 caption도 질의의 낱말로 찾는다")
    void findsCaptionWordWithParticle() {
        LuceneFeedSearchIndex index = indexOf(Map.of(IndexField.CAPTION, 1f));

        List<SearchHit> hits = index.search("커피", 10);

        assertThat(hits).extracting(SearchHit::feedId).containsExactly("coffee");
    }

    @Test
    @DisplayName("무게를 주지 않은 칸은 검색하지 않는다")
    void ignoresFieldsWithoutWeight() {
        LuceneFeedSearchIndex index = indexOf(Map.of(IndexField.CAPTION, 1f));

        List<SearchHit> hits = index.search("노트북", 10);

        assertThat(hits).isEmpty();
    }

    @Test
    @DisplayName("VLM 칸에 무게를 주면 그림 설명으로 찾는다")
    void findsByVlmFieldWhenWeighted() {
        LuceneFeedSearchIndex index = indexOf(Map.of(IndexField.CAPTION, 1f, IndexField.VLM_OBJECTS, 1f));

        List<SearchHit> hits = index.search("노트북", 10);

        assertThat(hits).extracting(SearchHit::feedId).containsExactly("coffee");
    }

    @Test
    @DisplayName("다른 말 칸에 무게를 주면 다른 말로 찾는다")
    void findsByAliasFieldWhenWeighted() {
        LuceneFeedSearchIndex index = indexOf(Map.of(IndexField.CAPTION, 1f, IndexField.VLM_ALIASES, 1f));

        List<SearchHit> hits = index.search("랩탑", 10);

        assertThat(hits).extracting(SearchHit::feedId).containsExactly("coffee");
    }

    @Test
    @DisplayName("분석 후 토큰이 없는 질의는 빈 결과를 돌려준다")
    void returnsEmptyForQueryWithoutTokens() {
        LuceneFeedSearchIndex index = indexOf(Map.of(IndexField.CAPTION, 1f));

        assertThat(index.search("을를", 10)).isEmpty();
    }

    @Test
    @DisplayName("벡터로 찾으면 질의 벡터와 가장 가까운 피드가 맨 위에 온다")
    void findsNearestFeedByVector() {
        LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(Map.of(IndexField.CAPTION, 1f));
        index.index(List.of(COFFEE.withEmbedding(new float[] {1f, 0f, 0f}),
                UMBRELLA.withEmbedding(new float[] {0f, 1f, 0f})));

        List<SearchHit> hits = index.searchByVector(new float[] {0.1f, 0.9f, 0f}, 2);

        assertThat(hits).extracting(SearchHit::feedId).containsExactly("umbrella", "coffee");
    }

    @Test
    @DisplayName("색인 전에 검색하면 예외가 난다")
    void failsWhenSearchingBeforeIndexing() {
        LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(Map.of(IndexField.CAPTION, 1f));

        assertThatThrownBy(() -> index.search("커피", 10)).isInstanceOf(IllegalStateException.class);
    }

    private static LuceneFeedSearchIndex indexOf(Map<IndexField, Float> weights) {
        LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(weights);
        index.index(List.of(COFFEE, UMBRELLA));
        return index;
    }

    private static SearchDocument document(String feedId, String title, List<String> captions, List<String> objects,
            List<String> aliases) {
        VlmDescription vlm = new VlmDescription(objects, List.of(), List.of(), "", List.of(), aliases, List.of(), List.of());
        return new SearchDocument(feedId, title, captions, vlm);
    }
}
