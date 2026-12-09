package com.harudle.event.santavillage.repository;

import com.harudle.event.santavillage.domain.SantaVillageLetter;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SantaVillageLetterRepository extends JpaRepository<SantaVillageLetter, UUID> {

    List<SantaVillageLetter> findAllByVillageIdOrderByCreatedAtAscIdAsc(UUID villageId);

    List<SantaVillageLetter> findAllByVillageIdOrderByCreatedAtDescIdDesc(UUID villageId);

    List<SantaVillageLetter> findAllByVillageIdAndIdIn(UUID villageId, Collection<UUID> ids);

    Optional<SantaVillageLetter> findByGenerationId(UUID generationId);

    long countByVillageId(UUID villageId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE SantaVillageLetter letter
            SET letter.seenAt = :seenAt
            WHERE letter.villageId = :villageId AND letter.seenAt IS NULL
            """)
    int markAllSeen(@Param("villageId") UUID villageId, @Param("seenAt") Instant seenAt);

    /** 친구가 지우지 않은 일기만 고른다. 지운 일기의 만화는 편지함에서 열지 않는다. */
    @Query("SELECT diary.id FROM Diary diary WHERE diary.id IN :diaryIds AND diary.deletedAt IS NULL")
    Set<UUID> findActiveDiaryIds(@Param("diaryIds") Collection<UUID> diaryIds);
}
