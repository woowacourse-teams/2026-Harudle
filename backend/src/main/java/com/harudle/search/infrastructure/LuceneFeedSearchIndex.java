package com.harudle.search.infrastructure;

import com.harudle.search.domain.FeedSearchIndex;
import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchHit;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.TokenStream;
import org.apache.lucene.analysis.tokenattributes.CharTermAttribute;
import org.apache.lucene.document.Document;
import org.apache.lucene.document.Field.Store;
import org.apache.lucene.document.KnnFloatVectorField;
import org.apache.lucene.document.StringField;
import org.apache.lucene.document.TextField;
import org.apache.lucene.index.DirectoryReader;
import org.apache.lucene.index.IndexWriter;
import org.apache.lucene.index.IndexWriterConfig;
import org.apache.lucene.index.StoredFields;
import org.apache.lucene.index.Term;
import org.apache.lucene.index.VectorSimilarityFunction;
import org.apache.lucene.search.BooleanClause.Occur;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.IndexSearcher;
import org.apache.lucene.search.KnnFloatVectorQuery;
import org.apache.lucene.search.Query;
import org.apache.lucene.search.ScoreDoc;
import org.apache.lucene.search.TermQuery;
import org.apache.lucene.store.ByteBuffersDirectory;
import org.apache.lucene.store.Directory;

/**
 * 피드 검색 코어 (Lucene, BM25).
 *
 * <ul>
 *   <li>색인: index()를 부를 때마다 메모리에 통째로 다시 만든다.</li>
 *   <li>칸: {@link IndexField}마다 따로 둔다. 어느 칸을 어떤 무게로 검색할지는 생성자의 fieldWeights가 정한다.</li>
 *   <li>분석기: 모든 글 칸에 Nori. 설정은 {@link KoreanAnalyzerSettings} (기본: DISCARD, Nori 기본 버릴 품사 + 보조 용언, 의존명사).</li>
 *   <li>질의: 칸마다 같은 분석기로 자른 토큰을 OR로 묶고, 칸 무게를 곱해 다시 OR로 묶는다.</li>
 *   <li>벡터: 문서에 임베딩이 있으면 벡터 칸(COSINE)에 넣고, searchByVector()로 가까운 피드를 찾는다.</li>
 * </ul>
 */
public class LuceneFeedSearchIndex implements FeedSearchIndex {

    private static final String FEED_ID = "feed_id";
    private static final String EMBEDDING = "embedding";

    private final Map<IndexField, Float> fieldWeights;
    private final Analyzer analyzer;
    private volatile Snapshot snapshot;

    public LuceneFeedSearchIndex(Map<IndexField, Float> fieldWeights) {
        this(fieldWeights, KoreanAnalyzerSettings.DEFAULT);
    }

    public LuceneFeedSearchIndex(Map<IndexField, Float> fieldWeights, KoreanAnalyzerSettings analyzerSettings) {
        if (fieldWeights.isEmpty()) {
            throw new IllegalArgumentException("fieldWeights must not be empty");
        }
        this.fieldWeights = Map.copyOf(fieldWeights);
        this.analyzer = analyzerSettings.createAnalyzer();
    }

    @Override
    public void index(List<SearchDocument> documents) {
        Directory directory = new ByteBuffersDirectory();
        IndexWriterConfig config = new IndexWriterConfig(analyzer).setCodec(EmbeddingVectorsFormat.codec());
        try (IndexWriter writer = new IndexWriter(directory, config)) {
            writer.addDocuments(documents.stream().map(this::toLuceneDocument).toList());
            writer.commit();
            // 검색기와 문서 글을 한 번에 바꿔서, 검색 결과의 피드 글을 다른 색인에서 꺼내지 않게 한다.
            Map<String, SearchDocument> byId = new HashMap<>();
            documents.forEach(document -> byId.put(document.feedId(), document.withEmbedding(null)));
            snapshot = new Snapshot(new IndexSearcher(DirectoryReader.open(directory)), Map.copyOf(byId));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public List<SearchHit> search(String query, int size) {
        BooleanQuery luceneQuery = toLuceneQuery(query);
        if (luceneQuery.clauses().isEmpty()) {
            return List.of();
        }
        return run(luceneQuery, size);
    }

    @Override
    public List<SearchHit> searchByVector(float[] queryVector, int size) {
        return run(new KnnFloatVectorQuery(EMBEDDING, queryVector, size), size);
    }

    @Override
    public Optional<SearchDocument> document(String feedId) {
        Snapshot current = snapshot;
        return current == null ? Optional.empty() : Optional.ofNullable(current.documents().get(feedId));
    }

    private List<SearchHit> run(Query luceneQuery, int size) {
        Snapshot currentSnapshot = snapshot;
        if (currentSnapshot == null) {
            throw new IllegalStateException("index() must be called before search()");
        }
        IndexSearcher current = currentSnapshot.searcher();
        try {
            ScoreDoc[] scoreDocs = current.search(luceneQuery, size).scoreDocs;
            StoredFields storedFields = current.storedFields();
            List<SearchHit> hits = new ArrayList<>();
            for (ScoreDoc scoreDoc : scoreDocs) {
                String feedId = storedFields.document(scoreDoc.doc).get(FEED_ID);
                hits.add(new SearchHit(feedId, scoreDoc.score));
            }
            return hits;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private Document toLuceneDocument(SearchDocument source) {
        Document document = new Document();
        document.add(new StringField(FEED_ID, source.feedId(), Store.YES));
        Arrays.stream(IndexField.values())
                .forEach(field -> field.valuesOf(source).stream()
                        .filter(value -> value != null && !value.isBlank())
                        .forEach(value -> document.add(new TextField(field.fieldName(), value, Store.NO))));
        if (source.embedding() != null) {
            document.add(new KnnFloatVectorField(EMBEDDING, source.embedding(), VectorSimilarityFunction.COSINE));
        }
        return document;
    }

    private BooleanQuery toLuceneQuery(String query) {
        BooleanQuery.Builder builder = new BooleanQuery.Builder();
        fieldWeights.forEach((field, weight) -> {
            BooleanQuery fieldQuery = toFieldQuery(field, query);
            if (!fieldQuery.clauses().isEmpty()) {
                builder.add(new BoostQuery(fieldQuery, weight), Occur.SHOULD);
            }
        });

        return builder.build();
    }

    private BooleanQuery toFieldQuery(IndexField field, String query) {
        BooleanQuery.Builder builder = new BooleanQuery.Builder();
        analyze(field, query).stream()
                .map(token -> new TermQuery(new Term(field.fieldName(), token)))
                .forEach(termQuery -> builder.add(termQuery, Occur.SHOULD));

        return builder.build();
    }

    private Set<String> analyze(IndexField field, String text) {
        Set<String> tokens = new LinkedHashSet<>();
        try (TokenStream stream = analyzer.tokenStream(field.fieldName(), text)) {
            CharTermAttribute term = stream.addAttribute(CharTermAttribute.class);
            stream.reset();
            while (stream.incrementToken()) {
                tokens.add(term.toString());
            }
            stream.end();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }

        return tokens;
    }

    private record Snapshot(IndexSearcher searcher, Map<String, SearchDocument> documents) {
    }
}
