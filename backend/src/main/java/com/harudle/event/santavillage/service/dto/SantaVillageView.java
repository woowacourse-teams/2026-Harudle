package com.harudle.event.santavillage.service.dto;

import com.harudle.event.santavillage.domain.MainPiece;
import com.harudle.event.santavillage.domain.Scenery;
import com.harudle.event.santavillage.domain.VillagePiece;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** 누구나 볼 수 있는 마을 모습. 주인의 공개 닉네임이 없으면 ownerNickname은 null이다. */
public record SantaVillageView(
        UUID villageId,
        String ownerNickname,
        MainPiece main,
        List<VillagePiece> pieces,
        Scenery scenery,
        int letterCount,
        OffsetDateTime opensAt,
        OffsetDateTime closesAt
) {
}
