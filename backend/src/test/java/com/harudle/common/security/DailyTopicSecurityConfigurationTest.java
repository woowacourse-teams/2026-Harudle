package com.harudle.common.security;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DailyTopicSecurityConfigurationTest {

    @Test
    @DisplayName("등록 토큰은 비워 둘 수 있지만 32자보다 짧으면 시작을 거절하고 값을 노출하지 않는다")
    void rejectsShortToken() {
        assertThatCode(() -> new DailyTopicSecurityConfiguration("")).doesNotThrowAnyException();
        assertThatCode(() -> new DailyTopicSecurityConfiguration("a".repeat(32))).doesNotThrowAnyException();
        assertThatThrownBy(() -> new DailyTopicSecurityConfiguration("short-token"))
                .isInstanceOf(IllegalStateException.class).hasMessageNotContaining("short-token");
    }
}
