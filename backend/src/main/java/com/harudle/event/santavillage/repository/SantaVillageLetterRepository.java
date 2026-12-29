package com.harudle.event.santavillage.repository;

import com.harudle.event.santavillage.domain.SantaVillageLetter;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 일기는 지워도 행이 남으므로, 친구가 일기를 지운 편지는 보내지 않은 편지처럼 모든 조회에서 뺀다. */
public interface SantaVillageLetterRepository extends JpaRepository<SantaVillageLetter, UUID> {

    String VISIBLE_IN_VILLAGE = """
            letter.villageId = :villageId AND EXISTS (
                SELECT 1 FROM Diary diary WHERE diary.id = letter.diaryId AND diary.deletedAt IS NULL
            )
            """;

    @Query("SELECT letter FROM SantaVillageLetter letter WHERE " + VISIBLE_IN_VILLAGE
            + " ORDER BY letter.createdAt ASC, letter.id ASC")
    List<SantaVillageLetter> findVisibleOldestFirst(@Param("villageId") UUID villageId);

    @Query("SELECT letter FROM SantaVillageLetter letter WHERE " + VISIBLE_IN_VILLAGE
            + " ORDER BY letter.createdAt DESC, letter.id DESC")
    List<SantaVillageLetter> findVisibleNewestFirst(@Param("villageId") UUID villageId);

    @Query("SELECT letter FROM SantaVillageLetter letter WHERE " + VISIBLE_IN_VILLAGE + " AND letter.id IN :ids")
    List<SantaVillageLetter> findVisibleByIds(@Param("villageId") UUID villageId, @Param("ids") Collection<UUID> ids);

    @Query("SELECT COUNT(letter) FROM SantaVillageLetter letter WHERE " + VISIBLE_IN_VILLAGE)
    long countVisible(@Param("villageId") UUID villageId);

    @Query("SELECT MAX(letter.createdAt) FROM SantaVillageLetter letter WHERE " + VISIBLE_IN_VILLAGE
            + " AND letter.senderUserId = :senderUserId")
    Optional<Instant> findLastVisibleSentAt(
            @Param("villageId") UUID villageId,
            @Param("senderUserId") UUID senderUserId
    );

    Optional<SantaVillageLetter> findByGenerationId(UUID generationId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE SantaVillageLetter letter
            SET letter.seenAt = :seenAt
            WHERE letter.villageId = :villageId AND letter.seenAt IS NULL
            """)
    int markAllSeen(@Param("villageId") UUID villageId, @Param("seenAt") Instant seenAt);
}
