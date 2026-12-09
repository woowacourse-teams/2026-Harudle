package com.harudle.event.santavillage.domain;

/** 마을 바닥 위의 자리와 방향. yaw는 라디안이다. */
public record Placement(double x, double z, double yaw) {

    public static final double MIN_X = -36;
    public static final double MAX_X = 36;
    public static final double MIN_Z = -40;
    public static final double MAX_Z = 16;

    public Placement {
        if (!within(x, MIN_X, MAX_X) || !within(z, MIN_Z, MAX_Z)) {
            throw new IllegalArgumentException("조각 위치가 마을 범위를 벗어났습니다.");
        }
        requireYaw(yaw);
    }

    static void requireYaw(double yaw) {
        if (!within(yaw, -Math.PI, Math.PI)) {
            throw new IllegalArgumentException("방향은 -π 이상 π 이하여야 합니다.");
        }
    }

    // NaN은 어느 비교도 참이 아니므로 범위 밖으로 처리된다.
    private static boolean within(double value, double min, double max) {
        return value >= min && value <= max;
    }
}
