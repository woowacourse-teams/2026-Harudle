package com.harudle.generation.diary.service.port;

import com.harudle.generation.diary.domain.CastSnapshotEntry;
import java.util.List;
import java.util.UUID;

/**
 * 생성 접수 시점에 회원의 등록 캐릭터 중 이 일기의 후보를 고른다.
 *
 * <p>후보가 없거나 기능이 꺼져 있으면 빈 목록을 반환하고, 생성은 등록 캐릭터 없이 기존 방식으로 진행한다.
 */
@FunctionalInterface
public interface CastSnapshotSelector {

    List<CastSnapshotEntry> select(UUID userId, String diaryText);

    static CastSnapshotSelector none() {
        return (userId, diaryText) -> List.of();
    }
}
