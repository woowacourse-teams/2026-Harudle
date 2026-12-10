package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class SantaVillageScheduleTest {

    @Test
    @DisplayName("설정이 없으면 한국 시간 12월 25일 0시에 열고 26일 0시에 마감한다")
    void defaultsToChristmasInKorea() {
        SantaVillageSchedule schedule = bind(Map.of());

        assertThat(schedule.opensAt()).isEqualTo(OffsetDateTime.parse("2026-12-25T00:00:00+09:00"));
        assertThat(schedule.closesAt()).isEqualTo(OffsetDateTime.parse("2026-12-26T00:00:00+09:00"));
        assertThat(schedule.isOpened(Instant.parse("2026-12-24T14:59:59.999Z"))).isFalse();
        assertThat(schedule.isOpened(Instant.parse("2026-12-24T15:00:00Z"))).isTrue();
        assertThat(schedule.isClosed(Instant.parse("2026-12-25T14:59:59.999Z"))).isFalse();
        assertThat(schedule.isClosed(Instant.parse("2026-12-25T15:00:00Z"))).isTrue();
    }

    @Test
    @DisplayName("ISO 8601 설정 값으로 개봉과 마감 시각을 바꾼다")
    void bindsConfiguredTimes() {
        SantaVillageSchedule schedule = bind(Map.of(
                "harudle.santa-village.opens-at", "2026-12-20T09:00:00+09:00",
                "harudle.santa-village.closes-at", "2026-12-21T09:00:00+09:00"
        ));

        assertThat(schedule.opensAt()).isEqualTo(OffsetDateTime.parse("2026-12-20T09:00:00+09:00"));
        assertThat(schedule.closesAt()).isEqualTo(OffsetDateTime.parse("2026-12-21T09:00:00+09:00"));
    }

    @Test
    @DisplayName("개봉 시각이 마감 시각보다 앞서지 않으면 설정을 거절해 앱이 시작하지 않는다")
    void rejectsOpeningNotBeforeClosing() {
        assertThatThrownBy(() -> bind(Map.of(
                "harudle.santa-village.opens-at", "2026-12-26T00:00:00+09:00",
                "harudle.santa-village.closes-at", "2026-12-26T00:00:00+09:00"
        ))).hasRootCauseInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> bind(Map.of("harudle.santa-village.closes-at", "2026-12-24T00:00:00+09:00")))
                .hasRootCauseInstanceOf(IllegalArgumentException.class);
    }

    private static SantaVillageSchedule bind(Map<String, String> properties) {
        return new Binder(new MapConfigurationPropertySource(properties))
                .bindOrCreate("harudle.santa-village", SantaVillageSchedule.class);
    }
}
