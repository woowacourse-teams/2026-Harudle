package com.harudle.character.repository;

import com.harudle.character.domain.UserCharacter;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

public interface UserCharacterRepository extends Repository<UserCharacter, UUID> {

    UserCharacter saveAndFlush(UserCharacter character);

    void delete(UserCharacter character);

    void flush();

    @Query("""
            SELECT character FROM UserCharacter character
            WHERE character.userId = :userId
            ORDER BY character.createdAt, character.id
            """)
    List<UserCharacter> findAllByUserId(@Param("userId") UUID userId);

    @Query("""
            SELECT character FROM UserCharacter character
            WHERE character.id = :id AND character.userId = :userId
            """)
    Optional<UserCharacter> findByIdAndUserId(@Param("id") UUID id, @Param("userId") UUID userId);

    /**
     * 같은 회원의 캐릭터 추가와 수정을 직렬화한다. 캐릭터 수, 주인공 수와 이름·별칭 중복은
     * 회원의 여러 캐릭터를 함께 봐야 하므로 회원 행을 잠근 뒤 검사한다.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    @Query(value = "SELECT id FROM users WHERE id = :userId FOR UPDATE", nativeQuery = true)
    Optional<UUID> lockUser(@Param("userId") UUID userId);
}
