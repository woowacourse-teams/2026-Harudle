package com.harudle.event.santavillage.domain;

/** 마을 주인이 고른 편지가 모이는 곳. */
public record MainPiece(MainKind kind, Look look, double yaw) {

    public MainPiece {
        if (kind == null || look == null) {
            throw new IllegalArgumentException("편지가 모이는 곳의 종류와 꾸밈은 필수입니다.");
        }
        Placement.requireYaw(yaw);
    }
}
