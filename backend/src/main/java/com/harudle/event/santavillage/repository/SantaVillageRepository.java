package com.harudle.event.santavillage.repository;

import com.harudle.event.santavillage.domain.SantaVillage;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SantaVillageRepository extends JpaRepository<SantaVillage, UUID> {

    Optional<SantaVillage> findByOwnerUserId(UUID ownerUserId);

    boolean existsByOwnerUserId(UUID ownerUserId);

    /** 편지 수 상한과 같은 생성의 재전송 판단을 마을 단위로 줄 세운다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT village FROM SantaVillage village WHERE village.id = :id")
    Optional<SantaVillage> findByIdForUpdate(@Param("id") UUID id);
}
