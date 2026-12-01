package com.harudle.character.service;

import com.harudle.auth.application.InvalidCurrentUserException;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.ExtraDescriptionTranslation;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.repository.UserCharacterRepository;
import com.harudle.character.service.exception.CharacterLimitExceededException;
import com.harudle.character.service.exception.CharacterNameAlreadyUsedException;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.exception.CharacterProtagonistAlreadyExistsException;
import com.harudle.character.service.exception.CharacterVersionConflictException;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 회원의 캐릭터를 등록, 수정, 삭제한다.
 *
 * <p>캐릭터 수, 주인공 수와 이름·별칭 중복은 회원 행을 잠근 뒤 검사한다. 이름과 주인공 수는 DB 제약으로도
 * 한 번 더 막는다. 이름과 별칭은 일기 본문에서 캐릭터를 찾는 기준이므로 같은 회원의 다른 캐릭터와 겹칠 수 없다.
 */
@Service
public class CharacterService {

    public static final int MAX_CHARACTER_COUNT = 8;
    private static final String UNIQUE_VIOLATION_SQL_STATE = "23505";
    private static final String NAME_CONSTRAINT = "uq_user_characters_name";
    private static final String PROTAGONIST_CONSTRAINT = "uq_user_characters_protagonist";

    private final UserCharacterRepository repository;

    public CharacterService(UserCharacterRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<UserCharacter> findAll(UUID userId) {
        return repository.findAllByUserId(userId);
    }

    @Transactional
    public UserCharacter create(UUID userId, CharacterCommand command) {
        lockUser(userId);
        List<UserCharacter> existing = repository.findAllByUserId(userId);
        if (existing.size() >= MAX_CHARACTER_COUNT) {
            throw new CharacterLimitExceededException();
        }
        UserCharacter character = new UserCharacter(
                userId,
                command.role(),
                command.name(),
                command.aliases(),
                command.appearance(),
                command.extraDescription()
        );
        validateAgainstOthers(character, existing);
        return save(character);
    }

    @Transactional
    public UserCharacter update(UUID userId, UUID characterId, long expectedVersion, CharacterCommand command) {
        lockUser(userId);
        UserCharacter character = repository.findByIdAndUserId(characterId, userId)
                .orElseThrow(CharacterNotFoundException::new);
        if (!Objects.equals(character.getVersion(), expectedVersion)) {
            throw new CharacterVersionConflictException();
        }
        // 조회 쿼리가 변경된 엔티티를 먼저 반영하지 않도록 다른 캐릭터를 수정 전에 읽는다.
        List<UserCharacter> others = repository.findAllByUserId(userId).stream()
                .filter(other -> !other.getId().equals(characterId))
                .toList();
        character.update(
                command.role(),
                command.name(),
                command.aliases(),
                command.appearance(),
                command.extraDescription()
        );
        validateAgainstOthers(character, others);
        return save(character);
    }

    /**
     * 추가 특징 변환 결과를 저장한다. 변환하는 동안 원문이 바뀌었거나 캐릭터가 삭제됐으면 저장하지 않고
     * 현재 캐릭터를 반환한다.
     */
    @Transactional
    public UserCharacter applyExtraDescriptionTranslation(
            UUID userId,
            UUID characterId,
            String sourceText,
            ExtraDescriptionTranslation translation
    ) {
        UserCharacter character = repository.findByIdAndUserId(characterId, userId)
                .orElseThrow(CharacterNotFoundException::new);
        if (character.applyExtraDescriptionTranslation(sourceText, translation)) {
            return save(character);
        }
        return character;
    }

    @Transactional
    public void delete(UUID userId, UUID characterId) {
        UserCharacter character = repository.findByIdAndUserId(characterId, userId)
                .orElseThrow(CharacterNotFoundException::new);
        repository.delete(character);
    }

    private void lockUser(UUID userId) {
        repository.lockUser(userId).orElseThrow(InvalidCurrentUserException::new);
    }

    private static void validateAgainstOthers(UserCharacter character, List<UserCharacter> others) {
        if (character.getRole() == CharacterRole.PROTAGONIST
                && others.stream().anyMatch(other -> other.getRole() == CharacterRole.PROTAGONIST)) {
            throw new CharacterProtagonistAlreadyExistsException();
        }
        Set<String> usedNames = new HashSet<>();
        others.forEach(other -> usedNames.addAll(other.namesForMatching()));
        if (character.namesForMatching().stream().anyMatch(usedNames::contains)) {
            throw new CharacterNameAlreadyUsedException();
        }
    }

    private UserCharacter save(UserCharacter character) {
        try {
            return repository.saveAndFlush(character);
        } catch (OptimisticLockingFailureException exception) {
            throw new CharacterVersionConflictException(exception);
        } catch (DataIntegrityViolationException exception) {
            String constraint = uniqueConstraintName(exception);
            if (NAME_CONSTRAINT.equals(constraint)) {
                throw new CharacterNameAlreadyUsedException(exception);
            }
            if (PROTAGONIST_CONSTRAINT.equals(constraint)) {
                throw new CharacterProtagonistAlreadyExistsException(exception);
            }
            throw exception;
        }
    }

    private static String uniqueConstraintName(DataIntegrityViolationException exception) {
        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause instanceof ConstraintViolationException violation
                    && UNIQUE_VIOLATION_SQL_STATE.equals(violation.getSQLState())) {
                return violation.getConstraintName();
            }
        }
        return null;
    }
}
