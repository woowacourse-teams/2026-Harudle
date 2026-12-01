package com.harudle.search.eval;

import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.ReciprocalRankFusion;
import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.infrastructure.IndexField;
import com.harudle.search.infrastructure.KoreanAnalyzerSettings;
import com.harudle.search.infrastructure.LuceneFeedSearchIndex;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.StreamSupport;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 골든셋 질의로 검색 코어를 돌려 TREC run 파일을 쓴다.
 *
 * <p>인자: corpus.jsonl vlm.jsonl queries.tsv out.run run-name field-weights [analyzer] [선택 사항]
 * <p>field-weights 예: title=1,caption=1 (칸 이름은 IndexField)
 * <p>analyzer (선택) 예: MIXED, DISCARD:VX,NNB (쪼개기 방식:더 버릴 품사)
 * <p>선택 사항:
 * <ul>
 *   <li>--mode bm25 | knn | rrf (기본 bm25). knn은 임베딩만, rrf는 BM25와 임베딩을 순위로 합친다.</li>
 *   <li>--doc-emb 피드 임베딩 jsonl (feed_id, embedding), --query-emb 질의 임베딩 jsonl (query_id, embedding):
 *   knn, rrf에 필요하다.</li>
 *   <li>--rrf-k RRF의 k (기본 60)</li>
 * </ul>
 * <p>run 한 줄: 질의ID Q0 피드UUID 순위 점수 run-name
 */
public class SearchEvalMain {

    private static final int RUN_DEPTH = 100;
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    public static void main(String[] args) {
        Options options = Options.parse(args);
        List<SearchDocument> documents = readDocuments(options.corpus(), options.vlm());
        List<Query> queries = readQueries(options.queries());
        Map<String, float[]> queryVectors = Map.of();
        if (options.mode() != Mode.BM25) {
            Map<String, float[]> documentVectors = readVectors(options.documentEmbeddings(), "feed_id");
            documents = documents.stream()
                    .map(document -> document.withEmbedding(required(documentVectors, document.feedId())))
                    .toList();
            queryVectors = readVectors(options.queryEmbeddings(), "query_id");
        }

        FeedSearchIndex index = new LuceneFeedSearchIndex(parseFieldWeights(options.fieldWeights()),
                options.analyzer());
        index.index(documents);

        Map<String, float[]> vectors = queryVectors;
        List<String> lines = queries.stream()
                .flatMap(query -> toRunLines(query, search(index, query, vectors, options), options.runName()).stream())
                .toList();
        write(options.out(), lines);
        System.out.printf("documents %d, queries %d, run lines %d, mode %s, fields %s, analyzer %s -> %s%n",
                documents.size(), queries.size(), lines.size(), options.mode(), options.fieldWeights(),
                options.analyzer(), options.out());
    }

    private static List<SearchHit> search(FeedSearchIndex index, Query query, Map<String, float[]> queryVectors,
            Options options) {
        return switch (options.mode()) {
            case BM25 -> index.search(query.text(), RUN_DEPTH);
            case KNN -> index.searchByVector(required(queryVectors, query.id()), RUN_DEPTH);
            case RRF -> ReciprocalRankFusion.fuse(List.of(
                    index.search(query.text(), RUN_DEPTH),
                    index.searchByVector(required(queryVectors, query.id()), RUN_DEPTH)
            ), options.rrfK(), RUN_DEPTH);
        };
    }

    private static float[] required(Map<String, float[]> vectors, String id) {
        float[] vector = vectors.get(id);
        if (vector == null) {
            throw new IllegalStateException("임베딩이 없는 항목: " + id);
        }
        return vector;
    }

    private static Map<String, float[]> readVectors(Path path, String idKey) {
        return readJsonLines(path).stream()
                .collect(Collectors.toMap(node -> node.get(idKey).asString(), node -> toFloats(node.get("embedding"))));
    }

    private static float[] toFloats(JsonNode array) {
        float[] vector = new float[array.size()];
        IntStream.range(0, vector.length).forEach(i -> vector[i] = (float) array.get(i).asDouble());
        return vector;
    }

    static Map<IndexField, Float> parseFieldWeights(String spec) {
        return Arrays.stream(spec.split(","))
                .map(pair -> pair.split("="))
                .collect(Collectors.toMap(pair -> IndexField.from(pair[0].trim()),
                        pair -> Float.parseFloat(pair[1].trim())));
    }

    static List<SearchDocument> readDocuments(Path corpusPath, Path vlmPath) {
        Map<String, JsonNode> vlmByFeedId = readJsonLines(vlmPath).stream()
                .collect(Collectors.toMap(node -> node.get("feed_id").asString(), Function.identity()));
        return readJsonLines(corpusPath).stream()
                .map(node -> toDocument(node, vlmByFeedId))
                .toList();
    }

    private static SearchDocument toDocument(JsonNode corpus, Map<String, JsonNode> vlmByFeedId) {
        String feedId = corpus.get("feed_id").asString();
        JsonNode vlm = vlmByFeedId.get(feedId);
        if (vlm == null) {
            throw new IllegalStateException("VLM 결과가 없는 피드: " + feedId);
        }
        VlmDescription description = new VlmDescription(
                strings(vlm.get("objects")),
                strings(vlm.get("place")),
                strings(vlm.get("actions")),
                vlm.get("scene").asString(),
                strings(vlm.get("mood")),
                strings(vlm.get("aliases")),
                strings(vlm.get("feelings")),
                strings(vlm.get("situations"))
        );
        return new SearchDocument(feedId, corpus.get("title").asString(), strings(corpus.get("captions")), description);
    }

    private static List<String> strings(JsonNode array) {
        if (array == null) {
            return List.of();
        }
        return StreamSupport.stream(array.spliterator(), false)
                .map(JsonNode::asString)
                .toList();
    }

    private static List<Query> readQueries(Path path) {
        return readLines(path).stream()
                .filter(line -> !line.isBlank())
                .map(line -> line.split("\t"))
                .map(columns -> new Query(columns[0], columns[1]))
                .toList();
    }

    private static List<String> toRunLines(Query query, List<SearchHit> hits, String runName) {
        return IntStream.range(0, hits.size())
                .mapToObj(i -> String.format("%s Q0 %s %d %.6f %s",
                        query.id(), hits.get(i).feedId(), i + 1, hits.get(i).score(), runName))
                .toList();
    }

    private static List<JsonNode> readJsonLines(Path path) {
        return readLines(path).stream()
                .filter(line -> !line.isBlank())
                .map(MAPPER::readTree)
                .toList();
    }

    private static List<String> readLines(Path path) {
        try {
            return Files.readAllLines(path, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void write(Path path, List<String> lines) {
        try {
            Files.write(path, new ArrayList<>(lines), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private record Query(String id, String text) {
    }

    private enum Mode {
        BM25, KNN, RRF
    }

    private record Options(Path corpus, Path vlm, Path queries, Path out, String runName, String fieldWeights,
            KoreanAnalyzerSettings analyzer, Mode mode, Path documentEmbeddings, Path queryEmbeddings, int rrfK) {

        private static final String USAGE = "usage: <corpus.jsonl> <vlm.jsonl> <queries.tsv> <out.run> <run-name> "
                + "<field-weights> [analyzer] [--mode bm25|knn|rrf] [--doc-emb path] [--query-emb path] [--rrf-k 60]";

        static Options parse(String[] args) {
            List<String> positional = new ArrayList<>();
            Map<String, String> named = new HashMap<>();
            for (int i = 0; i < args.length; i++) {
                if (args[i].startsWith("--") && i + 1 < args.length) {
                    named.put(args[i], args[++i]);
                    continue;
                }
                positional.add(args[i]);
            }
            if (positional.size() != 6 && positional.size() != 7) {
                throw new IllegalArgumentException(USAGE);
            }
            Mode mode = Mode.valueOf(named.getOrDefault("--mode", "bm25").toUpperCase());
            if (mode != Mode.BM25 && (!named.containsKey("--doc-emb") || !named.containsKey("--query-emb"))) {
                throw new IllegalArgumentException("knn, rrf에는 --doc-emb와 --query-emb가 필요합니다. " + USAGE);
            }
            return new Options(Path.of(positional.get(0)), Path.of(positional.get(1)), Path.of(positional.get(2)),
                    Path.of(positional.get(3)), positional.get(4), positional.get(5),
                    positional.size() == 7 ? KoreanAnalyzerSettings.parse(positional.get(6))
                            : KoreanAnalyzerSettings.DEFAULT,
                    mode, pathOrNull(named.get("--doc-emb")), pathOrNull(named.get("--query-emb")),
                    Integer.parseInt(named.getOrDefault("--rrf-k", "60")));
        }

        private static Path pathOrNull(String value) {
            return value == null ? null : Path.of(value);
        }
    }
}
