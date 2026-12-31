package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SearchRetryPolicyTest {

    private final SearchRetryPolicy policy = new SearchRetryPolicy(List.of(
            Duration.ofMinutes(1), Duration.ofMinutes(10), Duration.ofMinutes(30), Duration.ofHours(1)));

    @Test
    @DisplayName("실패한 시도 순서대로 1분, 10분, 30분, 1시간을 기다린다")
    void waitsLongerAfterEachFailure() {
        assertThat(policy.delayAfter(1)).contains(Duration.ofMinutes(1));
        assertThat(policy.delayAfter(2)).contains(Duration.ofMinutes(10));
        assertThat(policy.delayAfter(3)).contains(Duration.ofMinutes(30));
        assertThat(policy.delayAfter(4)).contains(Duration.ofHours(1));
    }

    @Test
    @DisplayName("다섯 번째 시도가 실패하면 더 기다리지 않는다")
    void stopsAfterFifthAttempt() {
        assertThat(policy.delayAfter(5)).isEmpty();
    }

    @Test
    @DisplayName("대기 시간이 없거나 0 이하이면 만들 수 없다")
    void rejectsInvalidDelays() {
        assertThatThrownBy(() -> new SearchRetryPolicy(List.of())).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new SearchRetryPolicy(List.of(Duration.ZERO)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
