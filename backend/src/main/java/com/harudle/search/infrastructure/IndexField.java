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

    /** "title=1,caption=1,vlm_objects=0.5" 형식의 칸 무게 글을 읽는다. */
    public static Map<IndexField, Float> parseWeights(String spec) {
        return Arrays.stream(spec.split(","))
                .map(String::trim)
                .filter(pair -> !pair.isEmpty())
                .map(pair -> pair.split("="))
                .collect(Collectors.toMap(pair -> from(pair[0].trim()), pair -> Float.parseFloat(pair[1].trim())));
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
