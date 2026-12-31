package com.harudle.dailytopic.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class DailyTopicScheduleTest {

    private static final LocalDate DATE = LocalDate.of(2027, 1, 5);

    @ParameterizedTest
    @CsvSource({
            "2027-01-05T19:59:59.999+09:00, true, false",
            "2027-01-05T20:00:00+09:00, false, true",
            "2027-01-05T20:59:59.999+09:00, false, true",
            "2027-01-05T21:00:00+09:00, false, false",
            "2027-01-06T20:30:00+09:00, false, false"
    })
    @DisplayName("한국 시간 오후 8시에 등록을 마감하고 발송을 시작하며 오후 9시에 발송을 끝낸다")
    void switchesFromRegistrationToSending(String at, boolean registrationOpen, boolean sending) {
        Instant now = OffsetDateTime.parse(at).toInstant();

        assertThat(DailyTopicSchedule.isRegistrationOpen(DATE, now)).isEqualTo(registrationOpen);
        assertThat(DailyTopicSchedule.isSendingTime(DATE, now)).isEqualTo(sending);
    }

    @Test
    @DisplayName("날짜는 UTC가 아닌 한국 시간 자정에 바뀐다")
    void changesDateAtKoreanMidnight() {
        assertThat(DailyTopicSchedule.dateAt(Instant.parse("2027-01-05T14:59:59Z"))).isEqualTo(DATE);
        assertThat(DailyTopicSchedule.dateAt(Instant.parse("2027-01-05T15:00:00Z"))).isEqualTo(DATE.plusDays(1));
    }
}
