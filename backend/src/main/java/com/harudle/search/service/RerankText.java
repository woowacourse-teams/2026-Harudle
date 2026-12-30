package com.harudle.search.service;

import com.harudle.search.domain.SearchDocument;
import java.util.ArrayList;
import java.util.List;

// search-lab scripts/rerank.py의 doc_text와 글자까지 같아야 평가한 재정렬과 같은 입력이 된다.
public final class RerankText {

    private RerankText() {
    }

    public static String of(SearchDocument document) {
        List<String> lines = new ArrayList<>();
        lines.add("제목: " + document.title());
        lines.add("대사:");
        List<String> captions = document.captions();
        for (int i = 0; i < captions.size(); i++) {
            lines.add("  " + (i + 1) + "컷: " + captions.get(i));
        }
        lines.add("장면: " + document.vlm().scene());
        lines.add("마음: " + String.join(", ", document.vlm().feelings()));
        lines.add("처지: " + String.join(", ", document.vlm().situations()));
        return String.join("\n", lines);
    }
}
