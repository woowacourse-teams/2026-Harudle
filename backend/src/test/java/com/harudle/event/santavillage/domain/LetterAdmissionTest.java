package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LetterAdmissionTest {

    private static final UUID OWNER = UUID.randomUUID();
    private static final UUID FRIEND = UUID.randomUUID();

    @Test
    @DisplayName("마감 전이고 상한보다 적으면 친구의 편지를 받는다")
    void admitsFriendBeforeLimit() {
        assertThatCode(() -> LetterAdmission.check(OWNER, FRIEND, false, 2, 3)).doesNotThrowAnyException();
        assertThatCode(() -> LetterAdmission.check(OWNER, FRIEND, false, 299)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("자기 마을에는 마감이나 상한보다 먼저 거절한다")
    void rejectsOwnVillageFirst() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, OWNER, true, 3, 3))
                .isInstanceOf(SantaVillageOwnVillageException.class);
    }

    @Test
    @DisplayName("마감 뒤에는 거절한다")
    void rejectsAfterClosing() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, true, 0, 3))
                .isInstanceOf(SantaVillageClosedException.class);
    }

    @Test
    @DisplayName("편지 수가 상한에 닿으면 거절한다")
    void rejectsWhenFull() {
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, 3, 3))
                .isInstanceOf(SantaVillageFullException.class);
        assertThatThrownBy(() -> LetterAdmission.check(OWNER, FRIEND, false, 300))
                .isInstanceOf(SantaVillageFullException.class);
    }
}
