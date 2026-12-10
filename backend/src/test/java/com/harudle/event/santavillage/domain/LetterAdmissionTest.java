package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageDailyLetterLimitException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LetterAdmissionTest {

    private static final UUID OWNER = UUID.randomUUID();
    private static final UUID FRIEND = UUID.randomUUID();
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    @Test
    @DisplayName("마감 전이고 오늘 보낸 편지가 없고 상한보다 적으면 친구의 편지를 받는다")
    void admitsFriendBeforeLimit() {
        assertThatCode(() -> LetterAdmission.check(OWNER, FRIEND, false, false, 2, 3)).doesNotThrowAnyException();
        assertThatCode(() -> LetterAdmission.check(OWNER, FRIEND, false, false, 299)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("자기 마을에는 마감이나 상한보다 먼저 거절한다")
    void rejectsOwnVillageFirst() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, OWNER, true, true, 3, 3))
                .isInstanceOf(SantaVillageOwnVillageException.class);
    }

    @Test
    @DisplayName("마감 뒤에는 오늘 보냈는지와 관계없이 마감으로 거절한다")
    void rejectsAfterClosing() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, true, true, 0, 3))
                .isInstanceOf(SantaVillageClosedException.class);
    }

    @Test
    @DisplayName("편지 수가 상한에 닿으면 거절한다")
    void rejectsWhenFull() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, false, 3, 3))
                .isInstanceOf(SantaVillageFullException.class);
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, false, 300))
                .isInstanceOf(SantaVillageFullException.class);
    }

    @Test
    @DisplayName("오늘 이 마을에 이미 보냈으면 거절하고, 상한에도 닿았으면 하루 한 통 제한으로 거절한다")
    void rejectsSecondLetterOfTheDayBeforeTheCap() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, true, 0, 3))
                .isInstanceOf(SantaVillageDailyLetterLimitException.class);
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, true, 3, 3))
                .isInstanceOf(SantaVillageDailyLetterLimitException.class);
    }

    @Test
    @DisplayName("보낸 적이 없거나 마지막 편지가 어제면 오늘 보낸 것이 아니다")
    void notSentTodayWhenNeverSentOrSentYesterday() {
        Clock noon = seoul("2026-12-20T12:00:00");

        assertThat(LetterAdmission.sentToday(Optional.empty(), noon)).isFalse();
        assertThat(LetterAdmission.sentToday(Optional.of(at("2026-12-19T12:00:00")), noon)).isFalse();
        assertThat(LetterAdmission.sentToday(Optional.of(at("2026-12-20T09:30:00")), noon)).isTrue();
    }

    @Test
    @DisplayName("하루는 한국 시간 자정에 바뀐다")
    void dayTurnsAtSeoulMidnight() {
        Instant lastSecond = at("2026-12-20T23:59:59");
        Instant midnight = at("2026-12-21T00:00:00");

        assertThat(LetterAdmission.sentToday(Optional.of(lastSecond), seoul("2026-12-20T23:59:59"))).isTrue();
        assertThat(LetterAdmission.sentToday(Optional.of(lastSecond), seoul("2026-12-21T00:00:00"))).isFalse();
        assertThat(LetterAdmission.sentToday(Optional.of(midnight), seoul("2026-12-21T23:59:59"))).isTrue();
    }

    private static Clock seoul(String localDateTime) {
        return Clock.fixed(at(localDateTime), SEOUL);
    }

    private static Instant at(String seoulLocalDateTime) {
        return LocalDateTime.parse(seoulLocalDateTime).atZone(SEOUL).toInstant();
    }
}
