package com.harudle.event.santavillage.domain;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.format.annotation.DateTimeFormat;

/**
 * 편지함 개봉과 편지 마감 시각. 환경 변수 HARUDLE_SANTA_VILLAGE_OPENS_AT, HARUDLE_SANTA_VILLAGE_CLOSES_AT으로
 * 바꿀 수 있고, 값이 없으면 한국 시간 2026-12-25 0시 개봉, 2026-12-26 0시 마감이다.
 */
@ConfigurationProperties(prefix = "harudle.santa-village")
public record SantaVillageSchedule(
        @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime opensAt,
        @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime closesAt
) {

    private static final OffsetDateTime DEFAULT_OPENS_AT = OffsetDateTime.parse("2026-12-25T00:00:00+09:00");
    private static final OffsetDateTime DEFAULT_CLOSES_AT = OffsetDateTime.parse("2026-12-26T00:00:00+09:00");

    public SantaVillageSchedule {
        opensAt = opensAt == null ? DEFAULT_OPENS_AT : opensAt;
        closesAt = closesAt == null ? DEFAULT_CLOSES_AT : closesAt;
        if (!opensAt.isBefore(closesAt)) {
            throw new IllegalArgumentException("산타마을 개봉 시각은 마감 시각보다 앞서야 합니다.");
        }
    }

    public boolean isOpened(Instant now) {
        return !now.isBefore(opensAt.toInstant());
    }

    public boolean isClosed(Instant now) {
        return !now.isBefore(closesAt.toInstant());
    }
}
