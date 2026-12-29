package com.harudle.event.santavillage.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 친구가 보낸 편지. 만화는 생성 기록과 일기를 가리키기만 하고 이야기 원문은 저장하지 않는다. */
@Entity
@Table(name = "santa_village_letters")
public class SantaVillageLetter {

    @Id
    private UUID id;

    @Column(name = "village_id", nullable = false, updatable = false)
    private UUID villageId;

    @Column(name = "sender_user_id", nullable = false, updatable = false)
    private UUID senderUserId;

    @Column(name = "sender_name", nullable = false, updatable = false, length = 12)
    private String senderName;

    @Column(name = "generation_id", nullable = false, updatable = false)
    private UUID generationId;

    @Column(name = "diary_id", nullable = false, updatable = false)
    private UUID diaryId;

    @Enumerated(EnumType.STRING)
    @Column(name = "piece_kind", nullable = false, updatable = false, length = 20)
    private PieceKind pieceKind;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "piece_look", nullable = false, updatable = false, columnDefinition = "jsonb")
    private Map<String, Object> pieceLook;

    @Enumerated(EnumType.STRING)
    @Column(name = "piece_size", nullable = false, updatable = false, length = 10)
    private PieceSize pieceSize;

    @Column(name = "x", nullable = false)
    private double x;

    @Column(name = "z", nullable = false)
    private double z;

    @Column(name = "yaw", nullable = false)
    private double yaw;

    @Column(name = "seen_at")
    private Instant seenAt;

    // 하루 한 통 제한이 보낸 시각을 서비스 시계로 세므로, 저장 시각도 같은 시계에서 받는다.
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected SantaVillageLetter() {
    }

    public static SantaVillageLetter create(
            UUID villageId,
            UUID senderUserId,
            String senderName,
            UUID generationId,
            UUID diaryId,
            LetterPiece piece,
            Instant sentAt
    ) {
        SantaVillageLetter letter = new SantaVillageLetter();
        letter.id = UUID.randomUUID();
        letter.villageId = villageId;
        letter.senderUserId = senderUserId;
        letter.senderName = senderName;
        letter.generationId = generationId;
        letter.diaryId = diaryId;
        letter.pieceKind = piece.kind();
        letter.pieceLook = piece.look().values();
        letter.pieceSize = piece.size();
        letter.moveTo(piece.placement());
        letter.createdAt = sentAt.truncatedTo(ChronoUnit.MICROS);
        return letter;
    }

    public void moveTo(Placement placement) {
        this.x = placement.x();
        this.z = placement.z();
        this.yaw = placement.yaw();
    }

    public VillagePiece toPiece() {
        return new VillagePiece(id, senderName, pieceKind, look(), pieceSize, new Placement(x, z, yaw));
    }

    public Look look() {
        return new Look(pieceLook);
    }

    public boolean isNew() {
        return seenAt == null;
    }

    public UUID getId() {
        return id;
    }

    public UUID getVillageId() {
        return villageId;
    }

    public UUID getSenderUserId() {
        return senderUserId;
    }

    public String getSenderName() {
        return senderName;
    }

    public UUID getDiaryId() {
        return diaryId;
    }

    public PieceKind getPieceKind() {
        return pieceKind;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
