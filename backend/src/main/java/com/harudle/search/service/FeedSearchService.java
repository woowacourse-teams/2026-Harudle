package com.harudle.search.service;

import com.harudle.feed.service.FeedListService;
import com.harudle.feed.service.dto.FeedPageResult;
import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.ReciprocalRankFusion;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.service.EmpathyReranking.Outcome;
import com.harudle.search.service.exception.SearchUnavailableException;
import com.harudle.search.service.port.TextEmbedder;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class FeedSearchService {

    static final int CANDIDATES = 100;
    private static final Logger log = LoggerFactory.getLogger(FeedSearchService.class);

    private final FeedSearchIndex index;
    private final BooleanSupplier indexReady;
    private final TextEmbedder queryEmbedder;
    private final FeedListService feeds;
    private final int rrfK;
    private final Optional<EmpathyReranking> empathy;

    public FeedSearchService(FeedSearchIndex index, BooleanSupplier indexReady, TextEmbedder queryEmbedder,
            FeedListService feeds, int rrfK, Optional<EmpathyReranking> empathy) {
        this.index = index;
        this.indexReady = indexReady;
        this.queryEmbedder = queryEmbedder;
        this.feeds = feeds;
        this.rrfK = rrfK;
        this.empathy = empathy;
    }

    public FeedPageResult search(@Nullable UUID viewerId, String rawQuery, int size) {
        String query = rawQuery == null ? "" : rawQuery.strip();
        if (query.isEmpty() || query.length() > 50 || size < 1 || size > 50) {
            throw new IllegalArgumentException("검색 조건이 올바르지 않습니다.");
        }
        if (!indexReady.getAsBoolean()) {
            throw new SearchUnavailableException();
        }
        long started = System.nanoTime();
        List<SearchHit> lexical = index.search(query, CANDIDATES);
        Optional<float[]> queryVector = embed(query);
        List<SearchHit> fused = queryVector
                .map(vector -> ReciprocalRankFusion.fuse(
                        List.of(lexical, index.searchByVector(vector, CANDIDATES)), rrfK, CANDIDATES))
                .orElse(lexical);
        // 공감 질의인지는 질의 벡터로 가른다. 벡터가 없거나 기능이 꺼져 있으면 RRF 순서 그대로다.
        Outcome outcome = queryVector.flatMap(vector -> empathy.map(e -> e.apply(query, vector, fused)))
                .orElseGet(() -> new Outcome(fused, false, false, 0));
        List<SearchHit> ranked = outcome.hits();
        List<UUID> feedIds = ranked.stream().map(hit -> UUID.fromString(hit.feedId())).toList();
        FeedPageResult result = feeds.getByIds(viewerId, feedIds, size);
        log.info("event=feed_search candidates={} results={} vector={} empathy={} reranked={} rerankMs={} elapsedMs={}",
                ranked.size(), result.items().size(), queryVector.isPresent(), outcome.routed(), outcome.reranked(),
                outcome.rerankMs(), (System.nanoTime() - started) / 1_000_000);
        return result;
    }

    // 질의 임베딩이 늦거나 실패해도 검색은 BM25 결과로 계속한다.
    private Optional<float[]> embed(String query) {
        try {
            return Optional.of(queryEmbedder.embed(query).vector());
        } catch (RuntimeException e) {
            log.warn("event=feed_search_embedding_failed exceptionType={}", e.getClass().getSimpleName());
            return Optional.empty();
        }
    }
}
