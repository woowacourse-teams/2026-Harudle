package com.harudle.search.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ReciprocalRankFusionTest {

    @Test
    @DisplayName("두 결과에 모두 있는 피드가 한쪽에만 있는 피드보다 위로 온다")
    void ranksFeedsFoundByBothAboveFeedsFoundByOne() {
        List<SearchHit> bm25 = hits("a", "b", "c");
        List<SearchHit> vector = hits("c", "d", "a");

        List<SearchHit> fused = ReciprocalRankFusion.fuse(List.of(bm25, vector), 60, 10);

        assertThat(fused).extracting(SearchHit::feedId).containsExactly("a", "c", "b", "d");
    }

    @Test
    @DisplayName("점수 크기는 보지 않고 순위만으로 합친다")
    void usesRanksNotScores() {
        List<SearchHit> bm25 = List.of(new SearchHit("a", 100f), new SearchHit("b", 99f));
        List<SearchHit> vector = List.of(new SearchHit("b", 0.9f), new SearchHit("a", 0.1f));

        List<SearchHit> fused = ReciprocalRankFusion.fuse(List.of(bm25, vector), 60, 10);

        assertThat(fused.get(0).score()).isEqualTo(fused.get(1).score());
    }

    @Test
    @DisplayName("요청한 개수만큼만 돌려준다")
    void limitsToSize() {
        List<SearchHit> fused = ReciprocalRankFusion.fuse(List.of(hits("a", "b", "c")), 60, 2);

        assertThat(fused).extracting(SearchHit::feedId).containsExactly("a", "b");
    }

    @Test
    @DisplayName("k가 0 이하이면 예외가 난다")
    void rejectsNonPositiveK() {
        assertThatThrownBy(() -> ReciprocalRankFusion.fuse(List.of(hits("a")), 0, 10))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static List<SearchHit> hits(String... feedIds) {
        return Arrays.stream(feedIds).map(id -> new SearchHit(id, 1f)).toList();
    }
}
