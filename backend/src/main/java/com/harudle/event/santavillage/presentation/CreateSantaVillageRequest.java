package com.harudle.event.santavillage.presentation;

import com.harudle.event.santavillage.domain.MainPiece;
import jakarta.validation.constraints.NotNull;

record CreateSantaVillageRequest(
        @NotNull(message = "편지가 모이는 곳은 필수입니다.")
        MainPiece main
) {
}
