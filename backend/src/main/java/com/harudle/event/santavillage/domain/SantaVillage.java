package com.harudle.event.santavillage.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "santa_villages")
public class SantaVillage {

    @Id
    private UUID id;

    @Column(name = "owner_user_id", nullable = false, updatable = false)
    private UUID ownerUserId;

    @Enumerated(EnumType.STRING)
    @Column(name = "main_kind", nullable = false, length = 20)
    private MainKind mainKind;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "main_look", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> mainLook;

    @Column(name = "main_yaw", nullable = false)
    private double mainYaw;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scenery", nullable = false, columnDefinition = "jsonb")
    private Map<String, Placement> scenery;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected SantaVillage() {
    }

    public static SantaVillage create(UUID ownerUserId, MainPiece main) {
        SantaVillage village = new SantaVillage();
        village.id = UUID.randomUUID();
        village.ownerUserId = ownerUserId;
        village.changeMain(main);
        village.scenery = Map.of();
        return village;
    }

    public void changeMain(MainPiece main) {
        this.mainKind = main.kind();
        this.mainLook = main.look().values();
        this.mainYaw = main.yaw();
    }

    public MainPiece main() {
        return new MainPiece(mainKind, new Look(mainLook), mainYaw);
    }

    public void moveScenery(Scenery moved) {
        this.scenery = scenery().merge(moved).placements();
    }

    public Scenery scenery() {
        return new Scenery(scenery);
    }

    public UUID getId() {
        return id;
    }

    public UUID getOwnerUserId() {
        return ownerUserId;
    }
}
