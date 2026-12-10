package com.harudle.event.santavillage.presentation;

import com.harudle.event.santavillage.domain.LetterAdmission;
import com.harudle.event.santavillage.domain.MainPiece;
import com.harudle.event.santavillage.domain.Placement;
import com.harudle.event.santavillage.domain.Scenery;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 세 값 모두 생략할 수 있다. 같은 편지가 여러 번 오면 마지막 자리를 쓴다. */
record UpdateSantaVillageRequest(
        MainPiece main,

        @Size(max = LetterAdmission.MAX_LETTERS_PER_VILLAGE, message = "옮길 조각은 {max}개 이하여야 합니다.")
        List<@NotNull(message = "옮길 조각은 비어 있을 수 없습니다.") @Valid PlacementChange> placements,

        Scenery scenery
) {

    Map<UUID, Placement> placementsByLetter() {
        Map<UUID, Placement> byLetter = new LinkedHashMap<>();
        if (placements != null) {
            placements.forEach(change -> byLetter.put(change.letterId(), change.placement()));
        }
        return byLetter;
    }

    Scenery movedScenery() {
        return scenery == null ? Scenery.empty() : scenery;
    }

    record PlacementChange(
            @NotNull(message = "편지 ID는 필수입니다.")
            UUID letterId,

            @NotNull(message = "조각 자리는 필수입니다.")
            Placement placement
    ) {
    }
}
