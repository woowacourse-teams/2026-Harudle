package com.harudle.search.eval;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchHit;
import com.harudle.search.infrastructure.KoreanAnalyzerSettings;
import com.harudle.search.infrastructure.LuceneFeedSearchIndex;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 검색어를 한 줄씩 입력받아 상위 결과를 화면에 보여 준다. 결과를 눈으로 확인하는 용도이며 점수 계산은 하지 않는다.
 *
 * <p>인자: corpus.jsonl vlm.jsonl field-weights [analyzer]
 */
public class SearchQueryMain {

    private static final int SIZE = 10;

    public static void main(String[] args) {
        if (args.length != 3 && args.length != 4) {
            throw new IllegalArgumentException("usage: <corpus.jsonl> <vlm.jsonl> <field-weights> [analyzer]");
        }
        KoreanAnalyzerSettings analyzerSettings = args.length == 4
                ? KoreanAnalyzerSettings.parse(args[3])
                : KoreanAnalyzerSettings.DEFAULT;
        List<SearchDocument> documents = SearchEvalMain.readDocuments(Path.of(args[0]), Path.of(args[1]));
        Map<String, SearchDocument> byFeedId = documents.stream()
                .collect(Collectors.toMap(SearchDocument::feedId, Function.identity()));
        LuceneFeedSearchIndex index = new LuceneFeedSearchIndex(
                SearchEvalMain.parseFieldWeights(args[2]), analyzerSettings);
        index.index(documents);
        System.out.printf("documents %d, fields %s, analyzer %s%n", documents.size(), args[2], analyzerSettings);
        System.out.println("검색어를 입력하세요. 빈 줄이나 Ctrl+D로 끝냅니다.");

        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String query = readLine(reader);
        while (query != null && !query.isBlank()) {
            print(query, index.search(query, SIZE), byFeedId);
            query = readLine(reader);
        }
    }

    private static void print(String query, List<SearchHit> hits, Map<String, SearchDocument> byFeedId) {
        System.out.printf("%n[%s] 결과 %d개%n", query, hits.size());
        for (int i = 0; i < hits.size(); i++) {
            SearchDocument document = byFeedId.get(hits.get(i).feedId());
            System.out.printf("%2d. %6.3f  %s  # %s%n      %s%n", i + 1, hits.get(i).score(),
                    document.feedId().substring(0, 8), document.title(), String.join(" / ", document.captions()));
        }
        System.out.print("> ");
        System.out.flush();
    }

    private static String readLine(BufferedReader reader) {
        try {
            return reader.readLine();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
