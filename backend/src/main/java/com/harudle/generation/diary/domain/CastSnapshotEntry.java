package com.harudle.generation.diary.domain;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * 생성 접수 시점에 고른 등록 캐릭터 후보 한 명의 스냅샷이다.
 *
 * <p>실행과 재시도는 캐릭터 프로필을 다시 읽지 않고 이 값을 쓴다. 그래서 생성 중이나 생성 후에
 * 프로필을 바꿔도 이 생성의 결과는 바뀌지 않는다. 캐릭터 ID와 version은 추적용이다.
 */
public record CastSnapshotEntry(
        String ref,
        UUID characterId,
        long characterVersion,
        String name,
        String relation,
        List<String> aliases,
        String appearance,
        String defaultOutfit,
        String hair
) {

    public CastSnapshotEntry {
        Objects.requireNonNull(ref, "후보 참조는 필수입니다.");
        Objects.requireNonNull(characterId, "캐릭터 ID는 필수입니다.");
        aliases = aliases == null ? List.of() : List.copyOf(aliases);
    }
}
