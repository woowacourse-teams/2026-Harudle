package com.harudle.search.service;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

// search-lab scripts/embed_v1.py의 text_of(TEXT_B)와 글자까지 같아야 평가한 임베딩과 같은 벡터가 나온다.
public final class EmbeddingText {

    public static final String VERSION = "B";

    private EmbeddingText() {
    }

    public static String of(VlmDescription vlm) {
        return Stream.of(
                        vlm.scene(),
                        joined(vlm.objects()),
                        joined(vlm.actions()),
                        joined(vlm.moods()),
                        joined(vlm.aliases()),
                        joined(vlm.feelings()),
                        joined(vlm.situations()))
                .filter(part -> part != null && !part.isEmpty())
                .collect(Collectors.joining(" / "));
    }

    private static String joined(List<String> values) {
        return String.join(", ", values);
    }
}
