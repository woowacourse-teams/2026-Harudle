package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

public enum IndexField {

    TITLE("title", document -> List.of(document.title())),
    CAPTION("caption", SearchDocument::captions),
    VLM_OBJECTS("vlm_objects", document -> document.vlm().objects()),
    VLM_PLACES("vlm_places", document -> document.vlm().places()),
    VLM_ACTIONS("vlm_actions", document -> document.vlm().actions()),
    VLM_SCENE("vlm_scene", document -> List.of(document.vlm().scene())),
    VLM_MOODS("vlm_moods", document -> document.vlm().moods()),
    VLM_ALIASES("vlm_aliases", document -> document.vlm().aliases()),
    VLM_FEELINGS("vlm_feelings", document -> document.vlm().feelings()),
    VLM_SITUATIONS("vlm_situations", document -> document.vlm().situations());

    private final String fieldName;
    private final Function<SearchDocument, List<String>> extractor;

    IndexField(String fieldName, Function<SearchDocument, List<String>> extractor) {
        this.fieldName = fieldName;
        this.extractor = extractor;
    }

    /**
     * "title=1,caption=1,vlm_objects=0.5" 형식의 칸 무게 글을 읽는다.
     *
     * <p>Lucene은 음수, NaN, Infinity 무게를 검색할 때 거절한다. 잘못된 설정이 검색 요청에서 터지지 않도록 서버 시작 때 거절한다.
     */
    public static Map<IndexField, Float> parseWeights(String spec) {
        return Arrays.stream(spec.split(","))
                .map(String::trim)
                .filter(pair -> !pair.isEmpty())
                .map(IndexField::splitPair)
                .collect(Collectors.toMap(pair -> from(pair[0]), pair -> weight(pair[0], pair[1])));
    }

    private static String[] splitPair(String pair) {
        String[] parts = pair.split("=", -1);
        if (parts.length != 2) {
            throw new IllegalArgumentException("field weight must be name=value: " + pair);
        }
        return new String[] {parts[0].trim(), parts[1].trim()};
    }

    private static float weight(String fieldName, String value) {
        float weight = Float.parseFloat(value);
        if (!Float.isFinite(weight) || weight < 0) {
            throw new IllegalArgumentException("field weight must be finite and >= 0: " + fieldName + "=" + value);
        }
        return weight;
    }

    public static IndexField from(String fieldName) {
        return Arrays.stream(values())
                .filter(field -> field.fieldName.equals(fieldName))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("unknown index field: " + fieldName));
    }

    public String fieldName() {
        return fieldName;
    }

    public List<String> valuesOf(SearchDocument document) {
        return extractor.apply(document);
    }
}
