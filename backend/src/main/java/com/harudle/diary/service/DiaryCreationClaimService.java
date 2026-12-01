package com.harudle.diary.service;

import com.harudle.diary.domain.Diary;
import com.harudle.diary.domain.DiarySourceTextCipher;
import com.harudle.diary.infrastructure.crypto.DiarySourceTextCryptoException;
import com.harudle.diary.repository.DiaryRepository;
import com.harudle.diary.service.dto.CreateDiaryCommand;
import com.harudle.diary.service.exception.DiaryNotFoundException;
import com.harudle.diary.service.exception.DiarySourceTextWriteException;
import com.harudle.generation.config.GenerationLifecycleProperties;
import com.harudle.generation.config.GenerationWorkerProperties;
import com.harudle.generation.diary.domain.DiaryGeneration;
import com.harudle.generation.diary.domain.GenerationStatus;
import com.harudle.generation.diary.repository.DiaryGenerationAdmissionLock;
import com.harudle.generation.diary.repository.DiaryGenerationRepository;
import com.harudle.generation.diary.service.DiaryGenerationCompletionService;
import com.harudle.generation.diary.service.GenerationQueueMetrics;
import com.harudle.generation.diary.service.RequestFingerprintGenerator;
import com.harudle.generation.diary.service.dto.GenerateDiaryImageCommand;
import com.harudle.generation.diary.service.exception.GenerationCapacityExceededException;
import com.harudle.generation.diary.service.exception.GenerationUnavailableException;
import com.harudle.generation.diary.service.exception.IdempotencyKeyConflictException;
import com.harudle.generation.diary.service.port.CastSnapshotSelector;
import com.harudle.generation.prompt.domain.GenerationPrompt;
import com.harudle.generation.prompt.repository.GenerationPromptRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
class DiaryCreationClaimService {

    private static final List<GenerationStatus> UNFINISHED_STATUSES =
            List.of(GenerationStatus.PENDING, GenerationStatus.PROCESSING);

    private final DiaryRepository diaryRepository;
    private final GenerationPromptRepository generationPromptRepository;
    private final DiaryGenerationRepository diaryGenerationRepository;
    private final DiaryGenerationCompletionService completionService;
    private final RequestFingerprintGenerator requestFingerprintGenerator;
    private final DiarySourceTextCipher sourceTextCipher;
    private final boolean newWritesEnabled;
    private final Clock clock;
    private final Duration processingTimeout;
    private final DiaryGenerationAdmissionLock admissionLock;
    private final int maxUnfinishedGenerations;
    private final GenerationQueueMetrics queueMetrics;
    private final CastSnapshotSelector castSnapshotSelector;

    @Autowired
    DiaryCreationClaimService(
            DiaryRepository diaryRepository,
            GenerationPromptRepository generationPromptRepository,
            DiaryGenerationRepository diaryGenerationRepository,
            DiaryGenerationCompletionService completionService,
            RequestFingerprintGenerator requestFingerprintGenerator,
            DiarySourceTextCipher sourceTextCipher,
            DiarySourceTextWriteProperties sourceTextWriteProperties,
            @Qualifier("serviceClock") Clock clock,
            GenerationLifecycleProperties generationLifecycleProperties,
            DiaryGenerationAdmissionLock admissionLock,
            GenerationWorkerProperties workerProperties,
            GenerationQueueMetrics queueMetrics,
            CastSnapshotSelector castSnapshotSelector
    ) {
        Duration processingTimeout = generationLifecycleProperties.processingTimeout();
        validateProcessingTimeout(processingTimeout);
        this.diaryRepository = diaryRepository;
        this.generationPromptRepository = generationPromptRepository;
        this.diaryGenerationRepository = diaryGenerationRepository;
        this.completionService = completionService;
        this.requestFingerprintGenerator = requestFingerprintGenerator;
        this.sourceTextCipher = sourceTextCipher;
        this.newWritesEnabled = sourceTextWriteProperties.newWritesEnabled();
        this.clock = clock;
        this.processingTimeout = processingTimeout;
        this.admissionLock = admissionLock;
        this.maxUnfinishedGenerations = workerProperties.concurrency();
        this.queueMetrics = queueMetrics;
        this.castSnapshotSelector = castSnapshotSelector;
    }

    DiaryCreationClaimService(
            DiaryRepository diaryRepository,
            GenerationPromptRepository generationPromptRepository,
            DiaryGenerationRepository diaryGenerationRepository,
            DiaryGenerationCompletionService completionService,
            RequestFingerprintGenerator requestFingerprintGenerator,
            DiarySourceTextCipher sourceTextCipher,
            DiarySourceTextWriteProperties sourceTextWriteProperties,
            @Qualifier("serviceClock") Clock clock,
            GenerationLifecycleProperties generationLifecycleProperties,
            DiaryGenerationAdmissionLock admissionLock,
            GenerationWorkerProperties workerProperties,
            GenerationQueueMetrics queueMetrics
    ) {
        this(diaryRepository, generationPromptRepository, diaryGenerationRepository, completionService,
                requestFingerprintGenerator, sourceTextCipher, sourceTextWriteProperties, clock,
                generationLifecycleProperties, admissionLock, workerProperties, queueMetrics,
                CastSnapshotSelector.none());
    }

    @Transactional(propagation = Propagation.MANDATORY)
    DiaryCreationClaim claim(CreateDiaryCommand command, boolean generationAvailable) {
        return claim(command, generationAvailable, null);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    DiaryCreationClaim claim(
            CreateDiaryCommand command,
            boolean generationAvailable,
            LocalDate usageDate
    ) {
        return claim(command, generationAvailable, usageDate, false);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    DiaryCreationClaim enqueue(CreateDiaryCommand command, boolean generationAvailable) {
        return enqueue(command, generationAvailable, null);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    DiaryCreationClaim enqueue(
            CreateDiaryCommand command,
            boolean generationAvailable,
            LocalDate usageDate
    ) {
        return claim(command, generationAvailable, usageDate, true);
    }

    private DiaryCreationClaim claim(
            CreateDiaryCommand command,
            boolean generationAvailable,
            LocalDate usageDate,
            boolean queueForWorker
    ) {
        if (queueForWorker) {
            admissionLock.acquire();
        }
        return diaryGenerationRepository
                .findByIdempotencyKeyForUpdate(command.idempotencyKey())
                .map(generation -> createExistingClaim(command, generation))
                .orElseGet(() -> createNewClaim(command, generationAvailable, usageDate, queueForWorker));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    Optional<DiaryCreationClaim> findExistingClaim(CreateDiaryCommand command) {
        return diaryGenerationRepository
                .findByIdempotencyKeyForUpdate(command.idempotencyKey())
                .map(generation -> createExistingClaim(command, generation));
    }

    private DiaryCreationClaim createExistingClaim(
            CreateDiaryCommand command,
            DiaryGeneration generation
    ) {
        Diary diary = diaryRepository.findByIdIncludingDeletedForUpdate(generation.getDiaryId())
                .orElseThrow(DiaryNotFoundException::new);
        if (!diary.isOwnedBy(command.userId())) {
            throw new IdempotencyKeyConflictException();
        }
        validateDiaryVisibility(diary, generation);
        GenerateDiaryImageCommand generationCommand = createGenerationCommand(command, diary);
        String requestFingerprint = diary.protectRequestFingerprint(
                sourceTextCipher, requestFingerprintGenerator.generate(generationCommand)
        );
        if (!generation.hasSameRequestFingerprint(requestFingerprint)) {
            throw new IdempotencyKeyConflictException();
        }
        interruptIfStale(generation, diary);
        return toClaim(diary, generation, false);
    }

    private DiaryCreationClaim createNewClaim(
            CreateDiaryCommand command,
            boolean generationAvailable,
            LocalDate usageDate,
            boolean queueForWorker
    ) {
        try {
            return persistNewClaim(command, generationAvailable, usageDate, queueForWorker);
        } catch (DiarySourceTextCryptoException exception) {
            throw new DiarySourceTextWriteException();
        }
    }

    private DiaryCreationClaim persistNewClaim(
            CreateDiaryCommand command,
            boolean generationAvailable,
            LocalDate usageDate,
            boolean queueForWorker
    ) {
        if (!newWritesEnabled) {
            throw GenerationUnavailableException.newDiaryWritesDisabled();
        }
        if (!generationAvailable) {
            throw GenerationUnavailableException.adaptersNotConfigured();
        }
        if (queueForWorker
                && diaryGenerationRepository.countByStatusIn(UNFINISHED_STATUSES) >= maxUnfinishedGenerations) {
            queueMetrics.capacityRejected();
            throw new GenerationCapacityExceededException();
        }
        GenerationPrompt prompt = generationPromptRepository.findFirstByOrderByIdDesc()
                .orElseThrow(GenerationUnavailableException::promptNotConfigured);
        Long promptId = prompt.getId();
        Diary diary = diaryRepository.save(Diary.create(
                command.userId(),
                command.diaryDate(),
                command.sourceText(),
                sourceTextCipher
        ));
        GenerateDiaryImageCommand generationCommand = createGenerationCommand(command, diary);
        String fingerprint = diary.protectRequestFingerprint(
                sourceTextCipher, requestFingerprintGenerator.generate(generationCommand)
        );
        DiaryGeneration generation = DiaryGeneration.pending(
                diary.getId(), promptId, command.idempotencyKey(), fingerprint, usageDate
        );
        if (prompt.supportsCast()) {
            // 요청 지문은 사용자의 요청만 나타내므로 서버가 고른 후보는 지문에 넣지 않고 생성 기록에 남긴다.
            generation.attachCastSnapshot(castSnapshotSelector.select(command.userId(), command.sourceText()));
        }
        if (!queueForWorker) {
            generation.startProcessing();
        }
        DiaryGeneration savedGeneration = diaryGenerationRepository.saveAndFlush(generation);
        return toClaim(diary, savedGeneration, true);
    }

    private void interruptIfStale(DiaryGeneration generation, Diary diary) {
        Instant currentTime = clock.instant();
        completionService.interruptIfStale(generation.getId(), currentTime, processingTimeout);
        if (generation.getStatus() == GenerationStatus.FAILED) {
            diary.delete(generation.getCompletedAt());
        }
    }

    private GenerateDiaryImageCommand createGenerationCommand(CreateDiaryCommand command, Diary diary) {
        return new GenerateDiaryImageCommand(
                command.userId(),
                diary.getId(),
                command.diaryDate(),
                command.sourceText(),
                command.idempotencyKey()
        );
    }

    private DiaryCreationClaim toClaim(
            Diary diary,
            DiaryGeneration generation,
            boolean newlyCreated
    ) {
        return new DiaryCreationClaim(
                diary.getId(),
                diary.getDiaryDate(),
                diary.decryptSourceText(sourceTextCipher),
                diary.getCreatedAt(),
                generation.getId(),
                generation.getStatus(),
                generation.getTitle(),
                generation.getImageObjectKey(),
                generation.getCompletedAt(),
                generation.getErrorCode(),
                newlyCreated,
                generation.getTokenUsage()
        );
    }

    private static void validateProcessingTimeout(Duration processingTimeout) {
        if (processingTimeout == null || processingTimeout.isZero() || processingTimeout.isNegative()) {
            throw new IllegalArgumentException("생성 처리 제한 시간은 양수여야 합니다.");
        }
    }

    private static void validateDiaryVisibility(Diary diary, DiaryGeneration generation) {
        if (diary.isDeleted() && generation.getStatus() != GenerationStatus.FAILED) {
            throw new DiaryNotFoundException();
        }
    }
}
