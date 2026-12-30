package com.harudle.generation.diary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "diary_generations")
public class DiaryGeneration {

    private static final int REQUEST_FINGERPRINT_HEX_LENGTH = 64;
    private static final Pattern REQUEST_FINGERPRINT_PATTERN = Pattern.compile(
            "^[0-9a-f]{" + REQUEST_FINGERPRINT_HEX_LENGTH + "}$"
    );

    @Id
    private UUID id;

    @Column(name = "diary_id", nullable = false)
    private UUID diaryId;

    @Column(name = "prompt_id", nullable = false)
    private Long generationPromptId;

    @Column(name = "idempotency_key", nullable = false)
    private UUID idempotencyKey;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "request_fingerprint", nullable = false, length = REQUEST_FINGERPRINT_HEX_LENGTH)
    private String requestFingerprint;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private GenerationStatus status;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "storyboard", columnDefinition = "jsonb")
    private Storyboard storyboard;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "token_usage", columnDefinition = "jsonb")
    private GenerationTokenUsage tokenUsage;

    @Column(name = "storyboard_provider", columnDefinition = "text")
    private String storyboardProvider;

    @Column(name = "storyboard_model", columnDefinition = "text")
    private String storyboardModel;

    @Column(name = "title", length = Storyboard.MAX_TITLE_LENGTH)
    private String title;

    @Column(name = "image_object_key", length = ImageObjectKeyPolicy.MAX_UTF8_BYTES)
    private String imageObjectKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "error_code", length = 50)
    private GenerationErrorCode errorCode;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "usage_date")
    private LocalDate usageDate;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "cast_snapshot", columnDefinition = "jsonb")
    private List<CastSnapshotEntry> castSnapshot;

    protected DiaryGeneration() {
    }

    /**
     * 접수 시점에 고른 등록 캐릭터 후보를 남긴다. 아직 처리하지 않은 생성에만 한 번 지정할 수 있다.
     * 후보가 없으면 등록 캐릭터를 쓰지 않는 기존 생성으로 남긴다.
     */
    public void attachCastSnapshot(List<CastSnapshotEntry> entries) {
        if (entries == null || entries.isEmpty()) {
            return;
        }
        if (castSnapshot != null) {
            throw new IllegalStateException("등록 캐릭터 후보는 한 번만 지정할 수 있습니다.");
        }
        if (status != GenerationStatus.PENDING && status != GenerationStatus.PROCESSING || completedAt != null) {
            throw new IllegalStateException("완료된 생성에는 등록 캐릭터 후보를 지정할 수 없습니다.");
        }
        this.castSnapshot = List.copyOf(entries);
    }

    /** 등록 캐릭터 후보 스냅샷. 등록 캐릭터를 쓰지 않는 생성은 빈 목록이다. */
    public List<CastSnapshotEntry> getCastSnapshot() {
        return castSnapshot == null ? List.of() : List.copyOf(castSnapshot);
    }

    private DiaryGeneration(
            UUID id,
            UUID diaryId,
            Long generationPromptId,
            UUID idempotencyKey,
            String requestFingerprint,
            LocalDate usageDate,
            GenerationStatus initialStatus
    ) {
        validateId(id);
        validateDiaryId(diaryId);
        validateGenerationPromptId(generationPromptId);
        validateIdempotencyKey(idempotencyKey);

        this.id = id;
        this.diaryId = diaryId;
        this.generationPromptId = generationPromptId;
        this.idempotencyKey = idempotencyKey;
        this.requestFingerprint = normalizeRequestFingerprint(requestFingerprint);
        this.usageDate = usageDate;
        this.status = initialStatus;
    }

    public static DiaryGeneration start(
            UUID diaryId,
            Long generationPromptId,
            UUID idempotencyKey,
            String requestFingerprint
    ) {
        return start(diaryId, generationPromptId, idempotencyKey, requestFingerprint, null);
    }

    public static DiaryGeneration start(
            UUID diaryId,
            Long generationPromptId,
            UUID idempotencyKey,
            String requestFingerprint,
            LocalDate usageDate
    ) {
        return new DiaryGeneration(
                UUID.randomUUID(),
                diaryId,
                generationPromptId,
                idempotencyKey,
                requestFingerprint,
                usageDate,
                GenerationStatus.PROCESSING
        );
    }

    public static DiaryGeneration pending(
            UUID diaryId,
            Long generationPromptId,
            UUID idempotencyKey,
            String requestFingerprint,
            LocalDate usageDate
    ) {
        return new DiaryGeneration(
                UUID.randomUUID(),
                diaryId,
                generationPromptId,
                idempotencyKey,
                requestFingerprint,
                usageDate,
                GenerationStatus.PENDING
        );
    }

    public UUID getId() {
        return id;
    }

    public UUID getDiaryId() {
        return diaryId;
    }

    public Long getGenerationPromptId() {
        return generationPromptId;
    }

    public UUID getIdempotencyKey() {
        return idempotencyKey;
    }

    public GenerationStatus getStatus() {
        return status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Storyboard getStoryboard() {
        return storyboard;
    }

    public String getTitle() {
        return title;
    }

    public GenerationTokenUsage getTokenUsage() {
        return tokenUsage;
    }

    public String getStoryboardProvider() {
        return storyboardProvider;
    }

    public String getStoryboardModel() {
        return storyboardModel;
    }

    public String getImageObjectKey() {
        return imageObjectKey;
    }

    public GenerationErrorCode getErrorCode() {
        return errorCode;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public LocalDate getUsageDate() {
        return usageDate;
    }

    public boolean hasSameRequestFingerprint(String requestFingerprint) {
        return MessageDigest.isEqual(
                this.requestFingerprint.getBytes(StandardCharsets.US_ASCII),
                normalizeRequestFingerprint(requestFingerprint).getBytes(StandardCharsets.US_ASCII)
        );
    }

    public void rebindSucceededRequestFingerprint(String requestFingerprint) {
        if (status != GenerationStatus.SUCCEEDED) {
            throw new IllegalStateException("생성이 완료된 일기의 요청 지문만 이전할 수 있습니다.");
        }
        this.requestFingerprint = normalizeRequestFingerprint(requestFingerprint);
    }

    public boolean notUsesImageObjectKey(String candidate) {
        return imageObjectKey == null || !imageObjectKey.equals(candidate);
    }

    public boolean matchesExecutableClaim(
            UUID diaryId,
            UUID idempotencyKey,
            String requestFingerprint
    ) {
        validateDiaryId(diaryId);
        validateIdempotencyKey(idempotencyKey);
        return this.diaryId.equals(diaryId)
                && this.idempotencyKey.equals(idempotencyKey)
                && hasSameRequestFingerprint(requestFingerprint)
                && status == GenerationStatus.PROCESSING;
    }

    public void startProcessing() {
        if (status != GenerationStatus.PENDING) {
            throw new IllegalStateException("대기 중인 생성 작업만 처리할 수 있습니다.");
        }
        this.status = GenerationStatus.PROCESSING;
    }

    public void succeed(Storyboard storyboard, String imageObjectKey, Instant completedAt) {
        succeed(storyboard, imageObjectKey, null, completedAt);
    }

    public void succeed(
            Storyboard storyboard,
            String imageObjectKey,
            GenerationTokenUsage tokenUsage,
            Instant completedAt
    ) {
        succeed(storyboard, imageObjectKey, tokenUsage, null, completedAt);
    }

    public void succeed(
            Storyboard storyboard,
            String imageObjectKey,
            GenerationTokenUsage tokenUsage,
            StoryboardProviderInfo providerInfo,
            Instant completedAt
    ) {
        validateProcessingStatus();
        validateStoryboard(storyboard);
        validateCompletedAt(completedAt);
        String normalizedImageObjectKey = normalizeImageObjectKey(imageObjectKey);

        this.storyboard = storyboard;
        this.tokenUsage = tokenUsage;
        recordStoryboardProvider(providerInfo);
        this.title = storyboard.title();
        this.imageObjectKey = normalizedImageObjectKey;
        this.errorCode = null;
        this.completedAt = completedAt;
        this.status = GenerationStatus.SUCCEEDED;
    }

    public void fail(GenerationErrorCode errorCode, Instant completedAt) {
        fail(errorCode, null, completedAt);
    }

    public void fail(GenerationErrorCode errorCode, StoryboardProviderInfo providerInfo, Instant completedAt) {
        validateProcessingStatus();
        completeFailure(errorCode, providerInfo, completedAt);
    }

    private void completeFailure(GenerationErrorCode errorCode, StoryboardProviderInfo providerInfo, Instant completedAt) {
        validateErrorCode(errorCode);
        validateCompletedAt(completedAt);

        this.errorCode = errorCode;
        recordStoryboardProvider(providerInfo);
        this.completedAt = completedAt;
        this.status = GenerationStatus.FAILED;
    }

    private void recordStoryboardProvider(StoryboardProviderInfo providerInfo) {
        this.storyboardProvider = providerInfo == null ? null : providerInfo.provider();
        this.storyboardModel = providerInfo == null ? null : providerInfo.model();
    }

    void interrupt(Instant completedAt) {
        fail(GenerationErrorCode.GENERATION_INTERRUPTED, completedAt);
    }

    public boolean interruptIfStale(Instant currentTime, Duration processingTimeout) {
        validateCurrentTime(currentTime);
        validateProcessingTimeout(processingTimeout);
        if (status != GenerationStatus.PROCESSING || updatedAt == null) {
            return false;
        }
        Instant staleCutoff = currentTime.minus(processingTimeout);
        if (updatedAt.isAfter(staleCutoff)) {
            return false;
        }
        interrupt(currentTime);
        return true;
    }

    public boolean expirePendingIfStale(Instant currentTime, Duration pendingTimeout) {
        validateCurrentTime(currentTime);
        validatePendingTimeout(pendingTimeout);
        if (status != GenerationStatus.PENDING || createdAt == null) {
            return false;
        }
        Instant staleCutoff = currentTime.minus(pendingTimeout);
        if (createdAt.isAfter(staleCutoff)) {
            return false;
        }
        completeFailure(GenerationErrorCode.GENERATION_PENDING_TIMEOUT, null, currentTime);
        return true;
    }

    private static String normalizeRequestFingerprint(String requestFingerprint) {
        validateRequestFingerprint(requestFingerprint);
        return requestFingerprint.strip();
    }

    private static String normalizeImageObjectKey(String imageObjectKey) {
        return ImageObjectKeyPolicy.normalizeRequired(imageObjectKey, "이미지 Object Key");
    }

    private static void validateId(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("생성 ID는 필수입니다.");
        }
    }

    private static void validateDiaryId(UUID diaryId) {
        if (diaryId == null) {
            throw new IllegalArgumentException("일기 ID는 필수입니다.");
        }
    }

    private static void validateGenerationPromptId(Long generationPromptId) {
        if (generationPromptId == null || generationPromptId <= 0) {
            throw new IllegalArgumentException("생성 프롬프트 ID는 양수여야 합니다.");
        }
    }

    private static void validateIdempotencyKey(UUID idempotencyKey) {
        if (idempotencyKey == null) {
            throw new IllegalArgumentException("멱등성 키는 필수입니다.");
        }
    }

    private static void validateRequestFingerprint(String requestFingerprint) {
        if (requestFingerprint == null
                || !REQUEST_FINGERPRINT_PATTERN.matcher(requestFingerprint.strip()).matches()) {
            String message = "요청 지문은 소문자 SHA-256 %d자리여야 합니다."
                    .formatted(REQUEST_FINGERPRINT_HEX_LENGTH);
            throw new IllegalArgumentException(message);
        }
    }

    private void validateProcessingStatus() {
        if (status != GenerationStatus.PROCESSING) {
            throw new IllegalStateException("처리 중인 생성 작업만 완료할 수 있습니다.");
        }
    }

    private static void validateStoryboard(Storyboard storyboard) {
        if (storyboard == null) {
            throw new IllegalArgumentException("스토리보드는 필수입니다.");
        }
    }

    private static void validateErrorCode(GenerationErrorCode errorCode) {
        if (errorCode == null) {
            throw new IllegalArgumentException("생성 오류 코드는 필수입니다.");
        }
    }

    private static void validateCompletedAt(Instant completedAt) {
        if (completedAt == null) {
            throw new IllegalArgumentException("완료 시각은 필수입니다.");
        }
    }

    private static void validateCurrentTime(Instant currentTime) {
        if (currentTime == null) {
            throw new IllegalArgumentException("현재 시각은 필수입니다.");
        }
    }

    private static void validateProcessingTimeout(Duration processingTimeout) {
        if (processingTimeout == null || processingTimeout.isZero() || processingTimeout.isNegative()) {
            throw new IllegalArgumentException("생성 처리 제한 시간은 양수여야 합니다.");
        }
    }

    private static void validatePendingTimeout(Duration pendingTimeout) {
        if (pendingTimeout == null || pendingTimeout.isZero() || pendingTimeout.isNegative()) {
            throw new IllegalArgumentException("생성 대기 제한 시간은 양수여야 합니다.");
        }
    }
}
