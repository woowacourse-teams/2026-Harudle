package com.harudle.search.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class IntentRouterTest {

    private final IntentRouter router = new IntentRouter(new float[] {1, 0}, new float[] {0, 1}, 0.1);

    @Test
    @DisplayName("공감 벡터와의 유사도에서 그 외 벡터와의 유사도를 뺀 값을 문턱값과 비교한다")
    void comparesMarginWithThreshold() {
        assertThat(router.margin(new float[] {3, 1})).isCloseTo((3 - 1) / Math.sqrt(10), within(1e-6));
        assertThat(router.isEmpathy(new float[] {3, 1})).isTrue();
        assertThat(router.isEmpathy(new float[] {1, 1})).isFalse();
        assertThat(router.isEmpathy(new float[] {1, 3})).isFalse();
    }

    @Test
    @DisplayName("벡터 길이가 달라도 방향만 본다")
    void ignoresVectorLength() {
        assertThat(router.margin(new float[] {30, 10})).isCloseTo(router.margin(new float[] {3, 1}), within(1e-6));
    }

    @Test
    @DisplayName("차원이 다른 질의 벡터는 비교하지 않는다")
    void rejectsDimensionMismatch() {
        assertThatThrownBy(() -> router.margin(new float[] {1, 0, 0})).isInstanceOf(IllegalArgumentException.class);
    }
}
