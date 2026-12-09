package com.harudle.event.santavillage.domain;

import java.util.UUID;

public record VillagePiece(
        UUID letterId,
        String senderName,
        PieceKind kind,
        Look look,
        PieceSize size,
        Placement placement
) {
}
