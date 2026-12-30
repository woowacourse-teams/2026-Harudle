package com.harudle.generation.diary.service.port.dto;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * 등장인물 구조(cast)를 사용하는 스토리보드 요청의 후보 목록이다.
 *
 * <p>이 값이 있는 요청은 {@code cast}와 패널별 {@code cast_ids}를 담는 응답 스키마를 사용한다.
 * 후보가 없어도 빈 목록으로 같은 스키마를 사용할 수 있다.
 */
public record StoryboardCastContext(List<CastCandidate> candidates) {

    public static final int MAX_CANDIDATE_COUNT = 8;

    public StoryboardCastContext {
        if (candidates == null) {
            throw new IllegalArgumentException("캐릭터 후보 목록은 필수입니다.");
        }
        if (candidates.stream().anyMatch(candidate -> candidate == null)) {
            throw new IllegalArgumentException("캐릭터 후보 목록에 null을 포함할 수 없습니다.");
        }
        candidates = List.copyOf(candidates);
        if (candidates.size() > MAX_CANDIDATE_COUNT) {
            throw new IllegalArgumentException(
                    "캐릭터 후보는 최대 %d명까지 지정할 수 있습니다.".formatted(MAX_CANDIDATE_COUNT)
            );
        }
        Set<String> refs = new HashSet<>();
        for (CastCandidate candidate : candidates) {
            if (!refs.add(candidate.ref())) {
                throw new IllegalArgumentException("캐릭터 후보 참조는 중복될 수 없습니다.");
            }
        }
    }

    public static StoryboardCastContext empty() {
        return new StoryboardCastContext(List.of());
    }

    public Optional<CastCandidate> find(String ref) {
        return candidates.stream()
                .filter(candidate -> candidate.ref().equals(ref))
                .findFirst();
    }
}
