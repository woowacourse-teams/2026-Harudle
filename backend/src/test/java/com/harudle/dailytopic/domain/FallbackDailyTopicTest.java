package com.harudle.dailytopic.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FallbackDailyTopicTest {

    @Test
    @DisplayName("같은 날짜에는 같은 예비 주제를, 다음 날에는 다른 예비 주제를 고른다")
    void rotatesByDate() {
        LocalDate date = LocalDate.of(2027, 1, 5);

        assertThat(FallbackDailyTopic.of(date)).isEqualTo(FallbackDailyTopic.of(date));
        assertThat(date.datesUntil(date.plusDays(30))).allSatisfy(day -> {
            assertThat(FallbackDailyTopic.of(day)).isNotEqualTo(FallbackDailyTopic.of(day.plusDays(1)));
            assertThat(FallbackDailyTopic.of(day).topic()).isNotBlank().hasSizeLessThanOrEqualTo(100);
            assertThat(FallbackDailyTopic.of(day).message()).isNotBlank().hasSizeLessThanOrEqualTo(200);
        });
    }
}
