package com.harudle.search.domain;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 여러 검색 결과를 순위로 합친다 (RRF). 피드마다 점수 = 각 결과에서 1 / (k + 순위)의 합. 점수 크기는 보지 않고 순위만 본다.
 */
public final class ReciprocalRankFusion {

    private ReciprocalRankFusion() {
    }

    public static List<SearchHit> fuse(List<List<SearchHit>> rankings, int k, int size) {
        if (k <= 0) {
            throw new IllegalArgumentException("k must be positive");
        }
        Map<String, Double> scores = new LinkedHashMap<>();
        for (List<SearchHit> ranking : rankings) {
            for (int rank = 1; rank <= ranking.size(); rank++) {
                scores.merge(ranking.get(rank - 1).feedId(), 1.0 / (k + rank), Double::sum);
            }
        }
        return scores.entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue(Comparator.reverseOrder())
                        .thenComparing(Map.Entry.comparingByKey()))
                .limit(size)
                .map(entry -> new SearchHit(entry.getKey(), entry.getValue().floatValue()))
                .toList();
    }
}
