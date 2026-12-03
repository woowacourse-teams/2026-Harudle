package com.harudle.character.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.auth.domain.User;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.character.domain.AppearanceStatus;
import com.harudle.character.domain.AppearanceTranslation;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.service.exception.CharacterLimitExceededException;
import com.harudle.character.service.exception.CharacterNameAlreadyUsedException;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.exception.CharacterProtagonistAlreadyExistsException;
import com.harudle.character.service.exception.CharacterVersionConflictException;
import com.harudle.support.ServiceIntegrationTestSupport;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@Transactional
class CharacterServicePersistenceTest extends ServiceIntegrationTestSupport {

    private static final String APPEARANCE = "짙은 갈색 단발에 동그란 안경";

    @Autowired
    private CharacterService characterService;

    @Autowired
    private CharacterCastCandidateSelector candidateSelector;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EntityManager entityManager;

    private UUID userId;

    @BeforeEach
    void setUp() {
        userId = userRepository.save(new User(null, "캐릭터 테스트", Instant.parse("2026-12-01T00:00:00Z"))).getId();
    }

    @Test
    @DisplayName("등록한 캐릭터의 별칭과 외형 설명을 저장하고 등록 순서대로 조회한다")
    void createAndFindAll() {
        characterService.create(userId, command(CharacterRole.PROTAGONIST, "지우", List.of("나")));
        characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of("민지랑")));
        flushAndClear();

        List<UserCharacter> characters = characterService.findAll(userId);

        assertThat(characters).extracting(UserCharacter::getName).containsExactly("지우", "민지");
        assertThat(characters.getFirst().getAliases()).containsExactly("나");
        assertThat(characters.getFirst().getAppearanceText()).isEqualTo(APPEARANCE);
        assertThat(characters.getFirst().getVersion()).isZero();
    }

    @Test
    @DisplayName("회원당 캐릭터는 8명까지 등록한다")
    void limitCharacterCount() {
        for (int index = 1; index <= CharacterService.MAX_CHARACTER_COUNT; index++) {
            characterService.create(userId, command(CharacterRole.FRIEND, "친구" + index, List.of()));
        }

        assertThatThrownBy(() -> characterService.create(userId, command(CharacterRole.FRIEND, "친구9", List.of())))
                .isInstanceOf(CharacterLimitExceededException.class);
    }

    @Test
    @DisplayName("다른 캐릭터의 이름이나 별칭과 겹치는 이름과 별칭은 쓸 수 없다")
    void rejectOverlappingNamesAndAliases() {
        characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of("민지랑")));

        assertThatThrownBy(() -> characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of())))
                .isInstanceOf(CharacterNameAlreadyUsedException.class);
        assertThatThrownBy(() -> characterService.create(userId,
                command(CharacterRole.FRIEND, "민지랑", List.of())))
                .isInstanceOf(CharacterNameAlreadyUsedException.class);
        assertThatThrownBy(() -> characterService.create(userId,
                command(CharacterRole.FRIEND, "도윤", List.of("민지"))))
                .isInstanceOf(CharacterNameAlreadyUsedException.class);
    }

    @Test
    @DisplayName("주인공은 회원당 한 명만 등록한다")
    void allowSingleProtagonist() {
        characterService.create(userId, command(CharacterRole.PROTAGONIST, "지우", List.of()));

        assertThatThrownBy(() -> characterService.create(userId,
                command(CharacterRole.PROTAGONIST, "지우2", List.of())))
                .isInstanceOf(CharacterProtagonistAlreadyExistsException.class);
    }

    @Test
    @DisplayName("조회한 version으로 수정하면 version이 증가하고 다른 version은 충돌로 거절한다")
    void updateWithVersion() {
        UserCharacter created = characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of()));
        flushAndClear();

        UserCharacter updated = characterService.update(userId, created.getId(), 0L,
                command(CharacterRole.FRIEND, "민지", List.of("민지야")));
        flushAndClear();

        assertThat(updated.getVersion()).isEqualTo(1L);
        assertThat(characterService.findAll(userId).getFirst().getAliases()).containsExactly("민지야");
        assertThatThrownBy(() -> characterService.update(userId, created.getId(), 0L,
                command(CharacterRole.FRIEND, "민지", List.of())))
                .isInstanceOf(CharacterVersionConflictException.class);
    }

    @Test
    @DisplayName("자기 자신의 이름과 별칭은 수정할 때 충돌로 보지 않는다")
    void allowOwnNamesOnUpdate() {
        UserCharacter created = characterService.create(userId,
                command(CharacterRole.FRIEND, "민지", List.of("민지랑")));

        UserCharacter updated = characterService.update(userId, created.getId(), created.getVersion(),
                command(CharacterRole.FRIEND, "민지", List.of("민지랑", "민지야")));

        assertThat(updated.getAliases()).containsExactly("민지랑", "민지야");
    }

    @Test
    @DisplayName("다른 회원의 캐릭터는 수정하거나 삭제할 수 없다")
    void hideOtherUsersCharacters() {
        UserCharacter created = characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of()));
        UUID otherUserId = userRepository.save(new User(null, "다른 회원", Instant.parse("2026-12-01T00:00:00Z")))
                .getId();

        assertThatThrownBy(() -> characterService.delete(otherUserId, created.getId()))
                .isInstanceOf(CharacterNotFoundException.class);
        assertThatThrownBy(() -> characterService.update(otherUserId, created.getId(), 0L,
                command(CharacterRole.FRIEND, "민지", List.of())))
                .isInstanceOf(CharacterNotFoundException.class);
    }

    @Test
    @DisplayName("캐릭터를 삭제하면 목록과 후보에서 빠진다")
    void deleteCharacter() {
        UserCharacter created = characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of()));

        characterService.delete(userId, created.getId());
        flushAndClear();

        assertThat(characterService.findAll(userId)).isEmpty();
        assertThat(candidateSelector.selectCandidates(userId, "민지랑 놀았다.")).isEmpty();
    }

    @Test
    @DisplayName("회원을 삭제하면 캐릭터도 함께 삭제된다")
    void cascadeOnUserDeletion() {
        characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of()));
        flushAndClear();

        entityManager.createNativeQuery("DELETE FROM users WHERE id = :userId")
                .setParameter("userId", userId)
                .executeUpdate();

        Number remaining = (Number) entityManager.createNativeQuery(
                        "SELECT COUNT(*) FROM user_characters WHERE user_id = :userId")
                .setParameter("userId", userId)
                .getSingleResult();
        assertThat(remaining.longValue()).isZero();
    }

    @Test
    @DisplayName("저장한 외형 변환 결과로 일기의 스토리보드 후보를 만든다")
    void selectCandidatesFromStoredCharacters() {
        UserCharacter jiwoo = characterService.create(userId, command(CharacterRole.PROTAGONIST, "지우", List.of()));
        characterService.create(userId, command(CharacterRole.FRIEND, "민지", List.of("민지랑")));
        characterService.applyAppearanceTranslation(userId, jiwoo.getId(), APPEARANCE, false, new AppearanceTranslation(
                true, "round glasses", "chin-length bob, dark brown hair", null, null));
        flushAndClear();

        var candidates = candidateSelector.selectCandidates(userId, "퇴근하고 민지랑 떡볶이를 먹었다.");

        assertThat(characterService.findAll(userId).getFirst().getAppearanceStatus())
                .isEqualTo(AppearanceStatus.APPLIED);
        assertThat(candidates).extracting(candidate -> candidate.ref() + " " + candidate.name())
                .containsExactly("c1 지우", "c2 민지");
        assertThat(candidates.getFirst().appearance()).isEqualTo("human-form; round glasses");
        assertThat(candidates.getFirst().hair()).isEqualTo("chin-length bob, dark brown hair");
        assertThat(candidates.get(1).appearance()).isEqualTo("human-form");
        assertThat(candidates.get(1).hair()).isNull();
    }

    @Test
    @DisplayName("반려동물은 외형 설명 없이 저장할 수 없다")
    void requirePetAppearance() {
        assertThatThrownBy(() -> characterService.create(userId,
                new CharacterCommand(CharacterRole.PET, "콩이", List.of(), " ")))
                .hasMessageContaining("어떤 동물인지");
    }

    private static CharacterCommand command(CharacterRole role, String name, List<String> aliases) {
        return new CharacterCommand(role, name, aliases, APPEARANCE);
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }
}
