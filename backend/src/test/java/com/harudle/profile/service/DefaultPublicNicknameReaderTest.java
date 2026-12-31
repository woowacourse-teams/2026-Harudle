package com.harudle.profile.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.harudle.auth.domain.User;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.profile.service.port.PublicNicknameReader;
import com.harudle.support.AuthJpaTestSupport;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class DefaultPublicNicknameReaderTest extends AuthJpaTestSupport {

    private static final Instant CREATED_AT = Instant.parse("2026-10-11T00:00:00Z");

    @Autowired
    private PublicNicknameReader reader;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TestEntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("업로드한 프로필 사진이 있어도 서명 주소를 만들지 않고 닉네임만 읽는다")
    void readsNicknameWithoutSigningProfileImage() {
        User user = saveProfile("신나는 토끼");
        jdbcTemplate.update("UPDATE users SET profile_image_object_key = ? WHERE id = ?",
                "harudle/profile-images/dev/" + user.getId() + "/photo.webp", user.getId());
        entityManager.clear();

        assertThat(reader.findNickname(user.getId())).contains("신나는 토끼");
        verify(storage, never()).createAccessUrl(any());
    }

    @Test
    @DisplayName("공개 프로필로 보여 줄 수 없는 회원은 빈 값을 반환한다")
    void returnsEmptyForHiddenProfiles() {
        User deleted = saveProfile("배고픈 판다");
        jdbcTemplate.update("UPDATE users SET deleted_at = ? WHERE id = ?",
                Timestamp.from(CREATED_AT.plusSeconds(60)), deleted.getId());
        User unassigned = userRepository.saveAndFlush(new User("legacy@example.com", "실명", CREATED_AT));
        User nicknameOnly = saveProfile("즐거운 펭귄");
        jdbcTemplate.update("UPDATE users SET profile_image_code = NULL WHERE id = ?", nicknameOnly.getId());
        entityManager.clear();

        assertThat(reader.findNickname(deleted.getId())).isEmpty();
        assertThat(reader.findNickname(unassigned.getId())).isEmpty();
        assertThat(reader.findNickname(nicknameOnly.getId())).isEmpty();
        assertThat(reader.findNickname(UUID.randomUUID())).isEmpty();
    }

    @Test
    @DisplayName("null 회원 ID는 거부한다")
    void rejectsNullId() {
        assertThatThrownBy(() -> reader.findNickname(null)).isInstanceOf(NullPointerException.class);
    }

    private User saveProfile(String nickname) {
        User user = new User("green@example.com", "실명", CREATED_AT);
        user.assignInitialPublicProfile(nickname, 1, CREATED_AT);
        return userRepository.saveAndFlush(user);
    }
}
