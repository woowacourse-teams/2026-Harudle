package com.harudle.search.domain;

import java.util.List;
import java.util.Optional;

public interface FeedSearchIndex {

    void index(List<SearchDocument> documents);

    List<SearchHit> search(String query, int size);

    List<SearchHit> searchByVector(float[] queryVector, int size);

    /** 마지막으로 색인한 문서. 재정렬에 넣을 글을 만들 때 쓴다. 임베딩은 담지 않는다. */
    Optional<SearchDocument> document(String feedId);
}
