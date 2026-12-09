package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlacementTest {

    @Test
    @DisplayName("마을 경계와 ±π 방향은 받는다")
    void acceptsBoundaries() {
        assertThatCode(() -> new Placement(-36, -40, -Math.PI)).doesNotThrowAnyException();
        assertThatCode(() -> new Placement(36, 16, Math.PI)).doesNotThrowAnyException();
        assertThatCode(() -> new MainPiece(MainKind.TEDDY, Look.empty(), Math.PI)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("마을 밖 자리, 범위 밖 방향과 NaN을 거절한다")
    void rejectsOutOfRange() {
        assertThatThrownBy(() -> new Placement(36.01, 0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Placement(0, 16.01, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Placement(0, -40.01, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Placement(0, 0, 3.15)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Placement(Double.NaN, 0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new MainPiece(MainKind.TREE, Look.empty(), -3.15))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
