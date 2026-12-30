package com.harudle.event.santavillage.domain;

import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageDailyLetterLimitException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/** 새 편지를 마을에 받을 수 있는지 정한다. 같은 생성으로 다시 보낸 편지는 이 검사 전에 기존 편지로 돌려준다. */
public final class LetterAdmission {

    public static final int MAX_LETTERS_PER_VILLAGE = 300;

    private LetterAdmission() {
    }

    public static void check(UUID ownerUserId, UUID senderUserId, boolean closed, boolean sentToday, long letterCount) {
        check(ownerUserId, senderUserId, closed, sentToday, letterCount, MAX_LETTERS_PER_VILLAGE);
    }

    static void check(
            UUID ownerUserId,
            UUID senderUserId,
            boolean closed,
            boolean sentToday,
            long letterCount,
            int maxLetters
    ) {
        if (ownerUserId.equals(senderUserId)) {
            throw new SantaVillageOwnVillageException();
        }
        if (closed) {
            throw new SantaVillageClosedException();
        }
        if (sentToday) {
            throw new SantaVillageDailyLetterLimitException();
        }
        if (letterCount >= maxLetters) {
            throw new SantaVillageFullException();
        }
    }

    /** 한 사람은 한 마을에 하루 한 통만 보낸다. 하루는 서비스 시계의 시간대인 한국 시간의 달력 하루다. */
    public static boolean sentToday(Optional<Instant> lastSentAt, Clock clock) {
        LocalDate today = LocalDate.now(clock);
        return lastSentAt.map(sentAt -> LocalDate.ofInstant(sentAt, clock.getZone()).equals(today)).orElse(false);
    }
}
