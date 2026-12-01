package com.harudle.search.domain;

import java.util.List;

public interface FeedSearchIndex {

    void index(List<SearchDocument> documents);

    List<SearchHit> search(String query, int size);

    List<SearchHit> searchByVector(float[] queryVector, int size);
}
