package com.harudle.event.santavillage.domain;

import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import java.util.UUID;

/** 새 편지를 마을에 받을 수 있는지 정한다. 같은 생성으로 다시 보낸 편지는 이 검사 전에 기존 편지로 돌려준다. */
public final class LetterAdmission {

    public static final int MAX_LETTERS_PER_VILLAGE = 300;

    private LetterAdmission() {
    }

    public static void check(UUID ownerUserId, UUID senderUserId, boolean closed, long letterCount) {
        check(ownerUserId, senderUserId, closed, letterCount, MAX_LETTERS_PER_VILLAGE);
    }

    static void check(UUID ownerUserId, UUID senderUserId, boolean closed, long letterCount, int maxLetters) {
        if (ownerUserId.equals(senderUserId)) {
            throw new SantaVillageOwnVillageException();
        }
        if (closed) {
            throw new SantaVillageClosedException();
        }
        if (letterCount >= maxLetters) {
            throw new SantaVillageFullException();
        }
    }
}
