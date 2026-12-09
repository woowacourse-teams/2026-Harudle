package com.harudle.event.santavillage.domain;

/** 친구가 편지와 함께 고른 조각과 자리. */
public record LetterPiece(PieceKind kind, Look look, PieceSize size, Placement placement) {

    public LetterPiece {
        if (kind == null || look == null || size == null || placement == null) {
            throw new IllegalArgumentException("조각의 종류, 꾸밈, 크기와 자리는 필수입니다.");
        }
    }
}
