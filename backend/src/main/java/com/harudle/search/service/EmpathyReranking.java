package com.harudle.search.service;

import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.IntentRouter;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.service.port.EmpathyReranker;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.stream.IntStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 공감 질의만 RRF 위 50개를 LLM 점수로 다시 줄 세운다 (search-lab rerank_fast.py list 방식).
 *
 * <p>공감인지는 검색에서 이미 만든 질의 벡터로 가르므로 API 호출이 늘지 않는다. 재정렬이 실패하거나 늦으면 RRF 순서를 그대로 쓴다.
 * 같은 점수는 원래 RRF 순서를 따르고, 51등 아래는 그대로 둔다.
 */
public class EmpathyReranking {

    static final int CANDIDATES = 50;
    private static final Logger log = LoggerFactory.getLogger(EmpathyReranking.class);

    private final IntentRouter router;
    private final EmpathyReranker reranker;
    private final FeedSearchIndex index;

    public EmpathyReranking(IntentRouter router, EmpathyReranker reranker, FeedSearchIndex index) {
        this.router = router;
        this.reranker = reranker;
        this.index = index;
    }

    public Outcome apply(String query, float[] queryVector, List<SearchHit> ranked) {
        if (!router.isEmpathy(queryVector)) {
            return new Outcome(ranked, false, false, 0);
        }
        long started = System.nanoTime();
        List<SearchHit> head = new ArrayList<>(ranked.subList(0, Math.min(CANDIDATES, ranked.size())));
        List<Integer> rerankable = IntStream.range(0, head.size())
                .filter(i -> index.document(head.get(i).feedId()).isPresent())
                .boxed()
                .toList();
        if (rerankable.size() < 2) {
            return new Outcome(ranked, true, false, 0);
        }
        // 모델이 앞에 놓인 만화를 좋게 보는 버릇을 줄이려고 섞어서 보낸다. 같은 질의는 같은 순서가 된다.
        List<Integer> order = new ArrayList<>(rerankable);
        Collections.shuffle(order, new Random(query.hashCode()));
        List<String> texts = order.stream()
                .map(i -> RerankText.of(index.document(head.get(i).feedId()).orElseThrow()))
                .toList();
        List<Integer> scores;
        try {
            scores = reranker.score(query, texts);
            if (scores.size() != texts.size()) {
                throw new IllegalStateException("score_count_mismatch");
            }
        } catch (RuntimeException e) {
            log.warn("event=feed_search_rerank_failed exceptionType={}", e.getClass().getSimpleName());
            return new Outcome(ranked, true, false, elapsedMs(started));
        }
        // 점수가 없는(문서를 못 찾은) 후보는 -1로 두어 50개 안에서 맨 뒤로 보낸다.
        int[] byRank = new int[head.size()];
        Arrays.fill(byRank, -1);
        for (int k = 0; k < order.size(); k++) {
            byRank[order.get(k)] = scores.get(k);
        }
        List<Integer> sorted = IntStream.range(0, head.size()).boxed()
                .sorted(Comparator.<Integer>comparingInt(i -> -byRank[i]).thenComparingInt(i -> i))
                .toList();
        List<SearchHit> result = new ArrayList<>(ranked.size());
        sorted.forEach(i -> result.add(head.get(i)));
        result.addAll(ranked.subList(head.size(), ranked.size()));
        return new Outcome(result, true, true, elapsedMs(started));
    }

    private static long elapsedMs(long started) {
        return (System.nanoTime() - started) / 1_000_000;
    }

    /** routed: 공감으로 갈랐는지, reranked: 재정렬 점수로 순서를 바꿨는지. */
    public record Outcome(List<SearchHit> hits, boolean routed, boolean reranked, long rerankMs) {
    }
}
