package com.harudle.event.santavillage.domain;

import java.util.UUID;

/** 마을에 놓인 친구 조각 하나. 편지 내용은 담지 않는다. */
public record VillagePiece(
        UUID letterId,
        String senderName,
        PieceKind kind,
        Look look,
        PieceSize size,
        Placement placement
) {
}
