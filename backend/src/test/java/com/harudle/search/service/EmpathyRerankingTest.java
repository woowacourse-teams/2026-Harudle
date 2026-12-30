package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.IntentRouter;
import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.service.port.EmpathyReranker;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class EmpathyRerankingTest {

    private static final float[] EMPATHY_QUERY = {1, 0};
    private static final float[] OTHER_QUERY = {0, 1};
    private static final List<String> IDS = List.of("a", "b", "c");
    private static final Function<List<String>, Set<String>> ALL = Set::copyOf;
    private static final Function<List<String>, Set<String>> NONE_EXPECTED = ids -> {
        throw new AssertionError("공감이 아닌 질의에서는 공개 검사를 부르지 않는다");
    };

    private final FeedSearchIndex index = mock(FeedSearchIndex.class);
    private final EmpathyReranker reranker = mock(EmpathyReranker.class);
    private final EmpathyReranking reranking = new EmpathyReranking(
            new IntentRouter(new float[] {1, 0}, new float[] {0, 1}, 0.0), reranker, index);

    @BeforeEach
    void documents() {
        IDS.forEach(id -> when(index.document(id)).thenReturn(Optional.of(document(id))));
    }

    @Test
    @DisplayName("공감 질의는 재정렬 점수가 높은 순으로 바꾸고, 같은 점수는 원래 순서를 따른다")
    void reordersEmpathyQueryByScore() {
        // 섞인 순서로 보내므로 글에 든 제목으로 점수를 정한다
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenAnswer(call -> {
            List<String> texts = call.getArgument(1);
            return texts.stream().map(text -> text.startsWith("제목: c") ? 9 : 2).toList();
        });

        EmpathyReranking.Outcome outcome = reranking.apply("쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ALL);

        assertThat(ids(outcome.hits())).containsExactly("c", "a", "b");
        assertThat(outcome.routed()).isTrue();
        assertThat(outcome.reranked()).isTrue();
    }

    @Test
    @DisplayName("공감이 아닌 질의는 재정렬을 부르지 않고 순서를 그대로 둔다")
    void keepsOrderForOtherQuery() {
        EmpathyReranking.Outcome outcome = reranking.apply("우산", OTHER_QUERY, hits("a", "b", "c"), NONE_EXPECTED);

        assertThat(ids(outcome.hits())).containsExactly("a", "b", "c");
        assertThat(outcome.routed()).isFalse();
        verifyNoInteractions(reranker);
    }

    @Test
    @DisplayName("재정렬이 실패하면 RRF 순서를 그대로 쓴다")
    void fallsBackWhenRerankFails() {
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenThrow(new IllegalStateException("timeout"));

        EmpathyReranking.Outcome outcome = reranking.apply("쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ALL);

        assertThat(ids(outcome.hits())).containsExactly("a", "b", "c");
        assertThat(outcome.routed()).isTrue();
        assertThat(outcome.reranked()).isFalse();
    }

    @Test
    @DisplayName("점수 개수가 만화 수와 다르면 RRF 순서를 그대로 쓴다")
    void fallsBackWhenScoreCountDiffers() {
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenReturn(List.of(9, 1));

        EmpathyReranking.Outcome outcome = reranking.apply("쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ALL);

        assertThat(ids(outcome.hits())).containsExactly("a", "b", "c");
        assertThat(outcome.reranked()).isFalse();
    }

    @Test
    @DisplayName("위 50개만 다시 줄 세우고 51등 아래는 그대로 둔다")
    void reranksOnlyTopCandidates() {
        String[] many = new String[EmpathyReranking.CANDIDATES + 2];
        for (int i = 0; i < many.length; i++) {
            many[i] = "f" + i;
            when(index.document(many[i])).thenReturn(Optional.of(document(many[i])));
        }
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenAnswer(call -> {
            List<String> texts = call.getArgument(1);
            assertThat(texts).hasSize(EmpathyReranking.CANDIDATES);
            return texts.stream().map(text -> text.startsWith("제목: f49\n") ? 10 : 0).toList();
        });

        List<String> result = ids(reranking.apply("쉬고 싶다", EMPATHY_QUERY, hits(many), ALL).hits());

        assertThat(result.get(0)).isEqualTo("f49");
        assertThat(result.subList(EmpathyReranking.CANDIDATES, result.size())).containsExactly("f50", "f51");
    }

    @Test
    @DisplayName("공개가 아닌 후보의 글은 재정렬에 보내지 않고 뒤로 보낸다")
    void doesNotSendHiddenCandidates() {
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenAnswer(call -> {
            List<String> texts = call.getArgument(1);
            assertThat(texts).hasSize(2).noneMatch(text -> text.startsWith("제목: a\n"));
            return texts.stream().map(text -> text.startsWith("제목: c") ? 9 : 2).toList();
        });

        EmpathyReranking.Outcome outcome = reranking.apply(
                "쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ids -> Set.of("b", "c"));

        assertThat(ids(outcome.hits())).containsExactly("c", "b", "a");
        verify(index, never()).document("a");
    }

    @Test
    @DisplayName("보낼 수 있는 후보가 둘보다 적으면 재정렬을 부르지 않는다")
    void skipsRerankWhenFewerThanTwoSendable() {
        EmpathyReranking.Outcome outcome = reranking.apply(
                "쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ids -> Set.of("b"));

        assertThat(ids(outcome.hits())).containsExactly("a", "b", "c");
        assertThat(outcome.reranked()).isFalse();
        verifyNoInteractions(reranker);
    }

    @Test
    @DisplayName("재정렬 도중 색인에서 문서가 빠져도 처음 찾은 글로 재정렬을 마친다")
    void keepsFirstLookupWhenIndexChanges() {
        // 두 번째 조회부터는 문서가 없다. 한 번만 찾으면 영향을 받지 않는다.
        when(index.document("b")).thenReturn(Optional.of(document("b")), Optional.empty());
        when(reranker.score(eq("쉬고 싶다"), anyList())).thenAnswer(call -> {
            List<String> texts = call.getArgument(1);
            return texts.stream().map(text -> text.startsWith("제목: b") ? 9 : 2).toList();
        });

        EmpathyReranking.Outcome outcome = reranking.apply("쉬고 싶다", EMPATHY_QUERY, hits("a", "b", "c"), ALL);

        assertThat(ids(outcome.hits())).containsExactly("b", "a", "c");
        assertThat(outcome.reranked()).isTrue();
    }

    private static SearchDocument document(String id) {
        return new SearchDocument(id, id, List.of("대사"), new VlmDescription(List.of(), List.of(), List.of(), "장면",
                List.of(), List.of(), List.of(), List.of()));
    }

    private static List<SearchHit> hits(String... ids) {
        return Arrays.stream(ids).map(id -> new SearchHit(id, 1f)).toList();
    }

    private static List<String> ids(List<SearchHit> hits) {
        return hits.stream().map(SearchHit::feedId).toList();
    }
}
