package com.harudle.search.domain;

import java.util.List;

/**
 * 피드 하나의 검색 재료. embedding은 그림 설명 글의 임베딩이며 없으면 null이다.
 */
public record SearchDocument(
        String feedId,
        String title,
        List<String> captions,
        VlmDescription vlm,
        float[] embedding
) {

    public SearchDocument {
        captions = List.copyOf(captions);
    }

    public SearchDocument(String feedId, String title, List<String> captions, VlmDescription vlm) {
        this(feedId, title, captions, vlm, null);
    }

    public SearchDocument withEmbedding(float[] embedding) {
        return new SearchDocument(feedId, title, captions, vlm, embedding);
    }

    /**
     * VLM이 그림을 보고 적은 설명. 버전마다 없는 칸은 빈 목록이다 (v0: aliases, feelings, situations 없음 / v1: places 없음).
     */
    public record VlmDescription(
            List<String> objects,
            List<String> places,
            List<String> actions,
            String scene,
            List<String> moods,
            List<String> aliases,
            List<String> feelings,
            List<String> situations
    ) {

        public VlmDescription {
            objects = List.copyOf(objects);
            places = List.copyOf(places);
            actions = List.copyOf(actions);
            moods = List.copyOf(moods);
            aliases = List.copyOf(aliases);
            feelings = List.copyOf(feelings);
            situations = List.copyOf(situations);
        }
    }
}
