package com.harudle.search.infrastructure;

import java.io.IOException;
import org.apache.lucene.codecs.Codec;
import org.apache.lucene.codecs.FilterCodec;
import org.apache.lucene.codecs.KnnVectorsFormat;
import org.apache.lucene.codecs.KnnVectorsReader;
import org.apache.lucene.codecs.KnnVectorsWriter;
import org.apache.lucene.codecs.lucene99.Lucene99HnswVectorsFormat;
import org.apache.lucene.codecs.perfield.PerFieldKnnVectorsFormat;
import org.apache.lucene.index.SegmentReadState;
import org.apache.lucene.index.SegmentWriteState;

/**
 * Lucene 기본 HNSW 벡터 형식에서 최대 차원만 넓힌 형식.
 *
 * <p>Lucene 기본 상한은 1024차원인데, OpenAI text-embedding-3-small은 1536차원이다. 저장과 검색은 기본 형식에 그대로 맡기고
 * 상한만 바꾼다. 형식 이름이 기본 형식과 같아서 저장된 색인은 기본 형식으로 읽힌다.
 */
final class EmbeddingVectorsFormat extends KnnVectorsFormat {

    static final int MAX_DIMENSIONS = 2048;

    private final KnnVectorsFormat delegate = new Lucene99HnswVectorsFormat();

    EmbeddingVectorsFormat() {
        super(new Lucene99HnswVectorsFormat().getName());
    }

    static Codec codec() {
        KnnVectorsFormat format = new EmbeddingVectorsFormat();
        PerFieldKnnVectorsFormat perField = new PerFieldKnnVectorsFormat() {
            @Override
            public KnnVectorsFormat getKnnVectorsFormatForField(String field) {
                return format;
            }
        };
        Codec base = Codec.getDefault();
        return new FilterCodec(base.getName(), base) {
            @Override
            public KnnVectorsFormat knnVectorsFormat() {
                return perField;
            }
        };
    }

    @Override
    public KnnVectorsWriter fieldsWriter(SegmentWriteState state) throws IOException {
        return delegate.fieldsWriter(state);
    }

    @Override
    public KnnVectorsReader fieldsReader(SegmentReadState state) throws IOException {
        return delegate.fieldsReader(state);
    }

    @Override
    public int getMaxDimensions(String fieldName) {
        return MAX_DIMENSIONS;
    }
}
