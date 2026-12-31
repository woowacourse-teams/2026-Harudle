package com.harudle.dailytopic.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

/** 추천 주제는 한국 시간 오후 8시에 등록을 마감하고 발송을 시작하며, 오후 9시가 지나면 보내지 않는다. */
public final class DailyTopicSchedule {

    private static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
    private static final LocalTime SENDING_STARTS = LocalTime.of(20, 0);
    private static final LocalTime SENDING_ENDS = LocalTime.of(21, 0);

    private DailyTopicSchedule() {
    }

    public static LocalDate dateAt(Instant now) {
        return LocalDate.ofInstant(now, ZONE);
    }

    public static boolean isRegistrationOpen(LocalDate date, Instant now) {
        return now.isBefore(startsAt(date));
    }

    public static boolean isSendingTime(LocalDate date, Instant now) {
        return !now.isBefore(startsAt(date)) && now.isBefore(endsAt(date));
    }

    public static Instant startsAt(LocalDate date) {
        return date.atTime(SENDING_STARTS).atZone(ZONE).toInstant();
    }

    public static Instant endsAt(LocalDate date) {
        return date.atTime(SENDING_ENDS).atZone(ZONE).toInstant();
    }
}
