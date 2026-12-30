package com.harudle.diary.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.diary.domain.Diary;
import com.harudle.diary.domain.DiarySourceTextCipher;
import com.harudle.diary.infrastructure.crypto.DiarySourceTextCryptoException;
import com.harudle.diary.repository.DiaryRepository;
import com.harudle.diary.service.dto.CreateDiaryCommand;
import com.harudle.diary.service.exception.DiaryNotFoundException;
import com.harudle.diary.service.exception.DiarySourceTextWriteException;
import com.harudle.generation.config.GenerationLifecycleProperties;
import com.harudle.generation.config.GenerationWorkerProperties;
import com.harudle.generation.diary.domain.CastSnapshotEntry;
import com.harudle.generation.diary.domain.DiaryGeneration;
import com.harudle.generation.diary.domain.GenerationErrorCode;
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
import com.harudle.support.DiarySourceTextTestSupport;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class DiaryCreationClaimServiceTest {

    private static final UUID USER_ID = UUID.fromString("08d69a34-6d70-4d42-a158-671bc67733c9");
    private static final UUID IDEMPOTENCY_KEY = UUID.fromString("7e5cc251-fdde-4cc0-a54e-2c8142750609");
    private static final LocalDate DIARY_DATE = LocalDate.of(2026, 8, 6);
    private static final Instant NOW = Instant.parse("2026-08-06T12:00:00Z");
    private static final int REQUEST_FINGERPRINT_HEX_LENGTH = 64;

    @Mock
    private DiaryRepository diaryRepository;

    @Mock
    private GenerationPromptRepository generationPromptRepository;

    @Mock
    private DiaryGenerationRepository diaryGenerationRepository;

    @Mock
    private DiaryGenerationCompletionService completionService;

    @Mock
    private RequestFingerprintGenerator requestFingerprintGenerator;

    @Mock
    private DiaryGenerationAdmissionLock admissionLock;

    @Mock
    private GenerationQueueMetrics queueMetrics;

    private DiaryCreationClaimService claimService;
    private DiarySourceTextCipher sourceTextCipher;

    @BeforeEach
    void setUp() {
        sourceTextCipher = spy(DiarySourceTextTestSupport.cipher());
        lenient().when(requestFingerprintGenerator.generate(any(GenerateDiaryImageCommand.class)))
                .thenAnswer(invocation -> fingerprintFor(invocation.getArgument(0)));
        claimService = createClaimService(true);
    }

    @ParameterizedTest
    @ValueSource(strings = {"ENCRYPT", "FINGERPRINT"})
    @DisplayName("신규 접수의 암호화 실패만 저장 전용 오류로 변환한다")
    void classifyNewClaimProtectionFailure(String failurePoint) {
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());
        GenerationPrompt prompt = createPrompt();
        when(generationPromptRepository.findFirstByOrderByIdDesc()).thenReturn(Optional.of(prompt));
        if ("ENCRYPT".equals(failurePoint)) {
            doThrow(new DiarySourceTextCryptoException()).when(sourceTextCipher)
                    .encrypt(any(UUID.class), any(UUID.class), anyString());
        } else {
            when(diaryRepository.save(any(Diary.class))).thenAnswer(invocation -> invocation.getArgument(0));
            doThrow(new DiarySourceTextCryptoException()).when(sourceTextCipher)
                    .protectRequestFingerprint(any(UUID.class), any(UUID.class), anyString(), anyInt(), anyString());
        }

        assertThatThrownBy(() -> claimService.enqueue(createCommand("오늘의 일기"), true))
                .isInstanceOf(DiarySourceTextWriteException.class)
                .hasNoCause();
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
        if ("ENCRYPT".equals(failurePoint)) {
            verify(diaryRepository, never()).save(any(Diary.class));
        }
    }

    @ParameterizedTest
    @ValueSource(longs = {1, 2})
    @DisplayName("미완료 작업이 동시 실행 수에 도달했으면 새 일기와 작업을 저장하지 않는다")
    void rejectNewGenerationAtCapacity(long unfinishedCount) {
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());
        when(diaryGenerationRepository.countByStatusIn(List.of(GenerationStatus.PENDING, GenerationStatus.PROCESSING)))
                .thenReturn(unfinishedCount);

        assertThatThrownBy(() -> claimService.enqueue(createCommand("오늘의 일기"), true))
                .isInstanceOf(GenerationCapacityExceededException.class);

        var order = inOrder(admissionLock, diaryGenerationRepository);
        order.verify(admissionLock).acquire();
        order.verify(diaryGenerationRepository).findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY);
        order.verify(diaryGenerationRepository)
                .countByStatusIn(List.of(GenerationStatus.PENDING, GenerationStatus.PROCESSING));
        verify(diaryRepository, never()).save(any(Diary.class));
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
        verify(queueMetrics).capacityRejected();
    }

    @Test
    @DisplayName("동시 실행 수가 3이면 미완료 작업이 2개일 때 한 건을 더 접수한다")
    void acceptNewGenerationBelowConfiguredCapacity() {
        claimService = createClaimService(3);
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());
        when(diaryGenerationRepository.countByStatusIn(List.of(GenerationStatus.PENDING, GenerationStatus.PROCESSING)))
                .thenReturn(2L);
        GenerationPrompt prompt = createPrompt();
        when(generationPromptRepository.findFirstByOrderByIdDesc()).thenReturn(Optional.of(prompt));
        when(diaryRepository.save(any(Diary.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(diaryGenerationRepository.saveAndFlush(any(DiaryGeneration.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        DiaryCreationClaim claim = claimService.enqueue(createCommand("오늘의 일기"), true);

        assertThat(claim.newlyCreated()).isTrue();
        assertThat(claim.generationStatus()).isEqualTo(GenerationStatus.PENDING);
        verify(queueMetrics, never()).capacityRejected();
    }

    @ParameterizedTest
    @EnumSource(value = GenerationStatus.class, names = {"PENDING", "PROCESSING"})
    @DisplayName("생성 방식에 맞는 상태로 일기와 생성 기록을 함께 저장한다")
    void claimNewDiaryCreation(GenerationStatus initialStatus) {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        GenerationPrompt prompt = createPrompt();
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());
        when(generationPromptRepository.findFirstByOrderByIdDesc()).thenReturn(Optional.of(prompt));
        when(diaryRepository.save(any(Diary.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(diaryGenerationRepository.saveAndFlush(any(DiaryGeneration.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        DiaryCreationClaim claim = initialStatus == GenerationStatus.PENDING
                ? claimService.enqueue(command, true, DIARY_DATE)
                : claimService.claim(command, true, DIARY_DATE);

        assertThat(claim.newlyCreated()).isTrue();
        assertThat(claim.sourceText()).isEqualTo(command.sourceText());
        assertThat(claim.generationStatus()).isEqualTo(initialStatus);
        assertThat(claim.title()).isNull();
        assertThat(claim.imageObjectKey()).isNull();
        assertThat(claim.completedAt()).isNull();
        ArgumentCaptor<DiaryGeneration> generationCaptor = ArgumentCaptor.forClass(DiaryGeneration.class);
        verify(diaryGenerationRepository).saveAndFlush(generationCaptor.capture());
        assertThat(generationCaptor.getValue().getStatus()).isEqualTo(initialStatus);
        assertThat(generationCaptor.getValue().getUsageDate()).isEqualTo(DIARY_DATE);
        ArgumentCaptor<Diary> diaryCaptor = ArgumentCaptor.forClass(Diary.class);
        verify(diaryRepository).save(diaryCaptor.capture());
        Diary savedDiary = diaryCaptor.getValue();
        assertThat(ReflectionTestUtils.getField(savedDiary, "sourceText"))
                .isNotEqualTo(command.sourceText());
        assertThat(generationCaptor.getValue().hasSameRequestFingerprint(
                savedDiary.protectRequestFingerprint(sourceTextCipher,
                        requestFingerprintGenerator.generate(new GenerateDiaryImageCommand(
                                USER_ID, savedDiary.getId(), DIARY_DATE, command.sourceText(), IDEMPOTENCY_KEY
                        )))
        )).isTrue();
    }

    @Test
    @DisplayName("대기 중인 같은 요청은 실행 가능 여부와 관계없이 기존 작업을 반환한다")
    void enqueueExistingPendingCreation() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = DiaryGeneration.pending(
                diary.getId(),
                1L,
                IDEMPOTENCY_KEY,
                diary.protectRequestFingerprint(DiarySourceTextTestSupport.cipher(),
                        requestFingerprintGenerator.generate(new GenerateDiaryImageCommand(
                                USER_ID, diary.getId(), DIARY_DATE, command.sourceText(), IDEMPOTENCY_KEY
                        ))),
                DIARY_DATE
        );
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        DiaryCreationClaim claim = claimService.enqueue(command, false);

        assertThat(claim.newlyCreated()).isFalse();
        assertThat(claim.diaryId()).isEqualTo(diary.getId());
        assertThat(claim.generationId()).isEqualTo(generation.getId());
        assertThat(claim.generationStatus()).isEqualTo(GenerationStatus.PENDING);
        verify(admissionLock).acquire();
        verify(queueMetrics, never()).capacityRejected();
        verify(diaryGenerationRepository, never()).countByStatusIn(any());
        verify(diaryRepository, never()).save(any(Diary.class));
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
    }

    @Test
    @DisplayName("실행할 수 없는 신규 요청은 대기 작업도 저장하지 않는다")
    void rejectNewPendingCreationWhenGenerationIsUnavailable() {
        CreateDiaryCommand command = createCommand("오늘의 일기");
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> claimService.enqueue(command, false))
                .isInstanceOf(GenerationUnavailableException.class);

        verify(diaryRepository, never()).save(any(Diary.class));
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
    }

    @Test
    @DisplayName("성공한 멱등 요청은 일기와 생성 기록을 새로 만들지 않는다")
    void claimExistingSuccessfulCreation() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(command, diary);
        generation.succeed(
                TestStoryboardFactory.create(),
                "generated/comic.png",
                Instant.parse("2026-08-06T12:00:00Z")
        );
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        DiaryCreationClaim claim = claimService.claim(command, false);

        assertThat(claim.newlyCreated()).isFalse();
        assertThat(claim.diaryId()).isEqualTo(diary.getId());
        assertThat(claim.title()).isEqualTo("친구와 보낸 하루");
        verify(diaryRepository, never()).save(any(Diary.class));
    }

    @Test
    @DisplayName("같은 멱등성 키를 다른 요청에 사용하면 충돌한다")
    void claimRejectsDifferentRequestForSameIdempotencyKey() {
        CreateDiaryCommand originalCommand = createCommand("원래 일기");
        CreateDiaryCommand differentCommand = createCommand("다른 일기");
        Diary diary = Diary.create(
                USER_ID, DIARY_DATE, originalCommand.sourceText(),
                DiarySourceTextTestSupport.cipher()
        );
        DiaryGeneration generation = createGeneration(originalCommand, diary);
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        assertThatThrownBy(() -> claimService.claim(differentCommand, true))
                .isInstanceOf(IdempotencyKeyConflictException.class);
        verify(sourceTextCipher, never()).decrypt(any(), any(), anyString(), anyInt());
    }

    @ParameterizedTest
    @ValueSource(ints = {0xD800, 0xDC00})
    @DisplayName("고립된 서로게이트 재요청은 요청 명령 생성 단계에서 거절한다")
    void rejectMalformedReplayBeforeClaim(int surrogate) {
        assertThatThrownBy(() -> createCommand(String.valueOf((char) surrogate)))
                .isExactlyInstanceOf(IllegalArgumentException.class)
                .hasMessage("일기 내용에 올바르지 않은 문자가 포함되어 있습니다.")
                .hasNoCause();
        verifyNoInteractions(sourceTextCipher, completionService, generationPromptRepository,
                diaryRepository, diaryGenerationRepository);
    }

    @Test
    @DisplayName("타인의 멱등성 키 재요청은 원문 복호화와 지문 처리 전에 거절한다")
    void rejectOtherUserBeforeReadingSourceText() {
        CreateDiaryCommand original = createCommand("오늘의 일기");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, original.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(original, diary);
        CreateDiaryCommand otherUserCommand = new CreateDiaryCommand(
                UUID.randomUUID(), DIARY_DATE, original.sourceText(), IDEMPOTENCY_KEY
        );
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        assertThatThrownBy(() -> claimService.claim(otherUserCommand, true))
                .isInstanceOf(IdempotencyKeyConflictException.class);
        verifyNoInteractions(sourceTextCipher);
    }

    @Test
    @DisplayName("삭제된 일기의 멱등 재요청은 기존 내용을 다시 노출하지 않는다")
    void rejectIdempotentReplayForDeletedDiary() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(command, diary);
        generation.succeed(TestStoryboardFactory.create(), "generated/comic.png", NOW.minusSeconds(2));
        diary.delete(NOW.minusSeconds(1));
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        assertThatThrownBy(() -> claimService.claim(command, true))
                .isInstanceOf(DiaryNotFoundException.class);

        verify(diaryRepository, never()).save(any(Diary.class));
    }

    @Test
    @DisplayName("실패로 폐기된 일기라도 같은 멱등성 키의 다른 요청은 충돌한다")
    void rejectDifferentRequestForFailedDiscardedDiary() {
        CreateDiaryCommand originalCommand = createCommand("원래 일기");
        CreateDiaryCommand differentCommand = createCommand("다른 일기");
        Diary diary = Diary.create(
                USER_ID, DIARY_DATE, originalCommand.sourceText(),
                DiarySourceTextTestSupport.cipher()
        );
        DiaryGeneration generation = createGeneration(originalCommand, diary);
        generation.fail(GenerationErrorCode.AI_PROVIDER_TIMEOUT, NOW.minusSeconds(1));
        diary.delete(NOW.minusSeconds(1));
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        assertThatThrownBy(() -> claimService.claim(differentCommand, true))
                .isInstanceOf(IdempotencyKeyConflictException.class);
    }

    @Test
    @DisplayName("실패로 폐기된 일기의 멱등 재요청은 저장된 실패를 복원한다")
    void claimExistingFailedDiscardedDiary() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(command, diary);
        Instant failedAt = NOW.minusSeconds(1);
        generation.fail(GenerationErrorCode.AI_PROVIDER_TIMEOUT, failedAt);
        diary.delete(failedAt);
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        DiaryCreationClaim claim = claimService.claim(command, true);

        assertThat(claim.generationStatus()).isEqualTo(GenerationStatus.FAILED);
        assertThat(claim.errorCode()).isEqualTo(GenerationErrorCode.AI_PROVIDER_TIMEOUT);
        assertThat(claim.newlyCreated()).isFalse();
    }

    @Test
    @DisplayName("처리 시간이 지난 생성은 중단하고 일기를 함께 폐기한다")
    void interruptStaleGenerationAndDiscardDiary() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(command, diary);
        ReflectionTestUtils.setField(
                generation,
                "updatedAt",
                NOW.minus(Duration.ofMinutes(31))
        );
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));
        when(completionService.interruptIfStale(
                generation.getId(),
                NOW,
                Duration.ofMinutes(30)
        )).thenAnswer(invocation -> generation.interruptIfStale(NOW, Duration.ofMinutes(30)));

        DiaryCreationClaim claim = claimService.claim(command, true);

        assertThat(claim.generationStatus()).isEqualTo(GenerationStatus.FAILED);
        assertThat(claim.errorCode()).isEqualTo(GenerationErrorCode.GENERATION_INTERRUPTED);
        assertThat(diary.isDeleted()).isTrue();
        assertThat(generation.getCompletedAt()).isEqualTo(NOW);
        verify(completionService).interruptIfStale(generation.getId(), NOW, Duration.ofMinutes(30));
    }

    @Test
    @DisplayName("동시 선점 복구 시 기존 멱등 요청이 없으면 빈 결과를 반환한다")
    void findNoConcurrentClaim() {
        CreateDiaryCommand command = createCommand("오늘 친구와 카페에 갔다.");
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());

        Optional<DiaryCreationClaim> claim = claimService.findExistingClaim(command);

        assertThat(claim).isEmpty();
        verify(diaryRepository, never()).save(any(Diary.class));
    }

    @Test
    @DisplayName("신규 요청은 AI 생성 어댑터가 없으면 선점하지 않는다")
    void claimRejectsNewCreationWithoutGenerationAdapter() {
        CreateDiaryCommand command = createCommand("오늘의 일기");
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> claimService.claim(command, false))
                .isInstanceOf(GenerationUnavailableException.class);
        verify(diaryRepository, never()).save(any(Diary.class));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("신규 작성 차단 시 어댑터 구성과 무관하게 저장과 암호화를 시작하지 않는다")
    void refuseNewClaimBeforePersistenceWhenWritesAreDisabled(boolean generationAvailable) {
        claimService = createClaimService(false);

        assertThatThrownBy(() -> claimService.claim(createCommand("오늘의 일기"), generationAvailable))
                .isInstanceOf(GenerationUnavailableException.class)
                .hasMessage("신규 일기 생성이 일시 중지되었습니다.");

        verifyNoInteractions(diaryRepository, generationPromptRepository, sourceTextCipher, completionService);
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
    }

    @Test
    @DisplayName("신규 작성 차단 시에도 암호문 일기의 성공한 멱등 요청을 복원한다")
    void replayEncryptedClaimsWhenWritesAreDisabled() {
        claimService = createClaimService(false);
        CreateDiaryCommand command = createCommand("오늘의 일기");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        DiaryGeneration generation = createGeneration(command, diary);
        generation.succeed(TestStoryboardFactory.create(), "generated/comic.png", NOW);
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId())).thenReturn(Optional.of(diary));

        DiaryCreationClaim replayed = claimService.claim(command, false);
        Optional<DiaryCreationClaim> recovered = claimService.findExistingClaim(command);

        assertThat(replayed.diaryId()).isEqualTo(diary.getId());
        assertThat(replayed.sourceText()).isEqualTo(command.sourceText());
        assertThat(replayed.generationStatus()).isEqualTo(GenerationStatus.SUCCEEDED);
        assertThat(replayed.newlyCreated()).isFalse();
        assertThat(recovered).contains(replayed);
        verify(diaryRepository, never()).save(any(Diary.class));
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
        verifyNoInteractions(generationPromptRepository);
    }

    @ParameterizedTest
    @EnumSource(value = GenerationStatus.class, names = {"PENDING", "SUCCEEDED"})
    @DisplayName("신규 작성 차단 중에도 전환하지 않은 평문 일기의 대기와 성공 재요청은 거절한다")
    void rejectLegacyClaimsWhenWritesAreDisabled(GenerationStatus generationStatus) {
        claimService = createClaimService(false);
        CreateDiaryCommand command = createCommand("전환 전 일기");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        ReflectionTestUtils.setField(diary, "sourceText", command.sourceText());
        ReflectionTestUtils.setField(diary, "sourceTextVersion", 0);
        DiaryGeneration generation = DiaryGeneration.pending(diary.getId(), 1L, IDEMPOTENCY_KEY,
                requestFingerprintGenerator.generate(new GenerateDiaryImageCommand(
                        USER_ID, diary.getId(), DIARY_DATE, command.sourceText(), IDEMPOTENCY_KEY
                )), DIARY_DATE);
        if (generationStatus == GenerationStatus.SUCCEEDED) {
            generation.startProcessing();
            generation.succeed(TestStoryboardFactory.create(), "generated/comic.png", NOW);
        }
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId())).thenReturn(Optional.of(diary));

        assertThatThrownBy(() -> claimService.enqueue(command, false))
                .isInstanceOf(DiarySourceTextCryptoException.class);
        assertThatThrownBy(() -> claimService.findExistingClaim(command))
                .isInstanceOf(DiarySourceTextCryptoException.class);

        verify(sourceTextCipher, never()).decrypt(any(), any(), anyString(), anyInt());
        verify(diaryRepository, never()).save(any(Diary.class));
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("신규 작성 중지 시 비동기 접수도 저장과 수용량 계산 전에 거절한다")
    void refuseNewEnqueueBeforePersistenceWhenWritesAreDisabled(boolean generationAvailable) {
        claimService = createClaimService(false);

        assertThatThrownBy(() -> claimService.enqueue(createCommand("오늘의 일기"), generationAvailable))
                .isInstanceOf(GenerationUnavailableException.class)
                .hasMessage("신규 일기 생성이 일시 중지되었습니다.");

        verify(admissionLock).acquire();
        verify(diaryGenerationRepository, never()).countByStatusIn(any());
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
        verifyNoInteractions(diaryRepository, generationPromptRepository, sourceTextCipher, completionService, queueMetrics);
    }

    @Test
    @DisplayName("신규 작성 중지 중에도 기존 암호문 대기 요청을 복원한다")
    void replayPendingClaimsWhenWritesAreDisabled() {
        claimService = createClaimService(false);
        CreateDiaryCommand command = createCommand("오늘의 일기");
        Diary diary = Diary.create(USER_ID, DIARY_DATE, command.sourceText(), DiarySourceTextTestSupport.cipher());
        GenerateDiaryImageCommand generationCommand = new GenerateDiaryImageCommand(
                USER_ID, diary.getId(), DIARY_DATE, command.sourceText(), IDEMPOTENCY_KEY
        );
        DiaryGeneration generation = DiaryGeneration.pending(
                diary.getId(), 1L, IDEMPOTENCY_KEY,
                diary.protectRequestFingerprint(DiarySourceTextTestSupport.cipher(),
                        requestFingerprintGenerator.generate(generationCommand)), DIARY_DATE
        );
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY))
                .thenReturn(Optional.of(generation));
        when(diaryRepository.findByIdIncludingDeletedForUpdate(diary.getId()))
                .thenReturn(Optional.of(diary));

        DiaryCreationClaim replayed = claimService.enqueue(command, false);

        assertThat(replayed.generationStatus()).isEqualTo(GenerationStatus.PENDING);
        assertThat(replayed.sourceText()).isEqualTo(command.sourceText());
        assertThat(replayed.newlyCreated()).isFalse();
        verify(diaryGenerationRepository, never()).countByStatusIn(any());
        verify(diaryGenerationRepository, never()).saveAndFlush(any(DiaryGeneration.class));
        verify(diaryRepository, never()).save(any(Diary.class));
        verifyNoInteractions(generationPromptRepository, queueMetrics);
    }

    private DiaryCreationClaimService createClaimService(boolean newWritesEnabled) {
        return createClaimService(newWritesEnabled, 1);
    }

    private DiaryCreationClaimService createClaimService(int concurrency) {
        return createClaimService(true, concurrency);
    }

    private DiaryCreationClaimService createClaimService(boolean newWritesEnabled, int concurrency) {
        return new DiaryCreationClaimService(
                diaryRepository,
                generationPromptRepository,
                diaryGenerationRepository,
                completionService,
                requestFingerprintGenerator,
                sourceTextCipher,
                new DiarySourceTextWriteProperties(newWritesEnabled),
                Clock.fixed(NOW, ZoneOffset.UTC),
                new GenerationLifecycleProperties(
                        Duration.ofMinutes(30), Duration.ofMinutes(1), Duration.ofSeconds(120), Duration.ofSeconds(5)
                ),
                admissionLock,
                new GenerationWorkerProperties(concurrency, Duration.ofSeconds(5)),
                queueMetrics,
                CastSnapshotSelector.none()
        );
    }

    @Test
    @DisplayName("등록 캐릭터를 지원하는 프롬프트면 접수 시 고른 후보를 생성 기록에 남기고 요청 지문은 바꾸지 않는다")
    void attachCastSnapshotWhenPromptSupportsCast() {
        CastSnapshotEntry entry = new CastSnapshotEntry("c1", UUID.randomUUID(), 0L, "지우", "protagonist",
                List.of(), "human-form", null, "bob haircut");
        CastSnapshotSelector selector = (userId, diaryText) ->
                userId.equals(USER_ID) && diaryText.equals("민지랑 놀았다.") ? List.of(entry) : List.of();
        claimService = createClaimService(selector);
        GenerationPrompt prompt = createPrompt();
        when(prompt.supportsCast()).thenReturn(true);
        stubNewClaim(prompt);

        claimService.enqueue(createCommand("민지랑 놀았다."), true);

        ArgumentCaptor<DiaryGeneration> generationCaptor = ArgumentCaptor.forClass(DiaryGeneration.class);
        verify(diaryGenerationRepository).saveAndFlush(generationCaptor.capture());
        assertThat(generationCaptor.getValue().getCastSnapshot()).containsExactly(entry);
        verify(requestFingerprintGenerator).generate(any(GenerateDiaryImageCommand.class));
    }

    @Test
    @DisplayName("등록 캐릭터를 지원하지 않는 프롬프트면 후보를 고르지 않는다")
    void skipCastSnapshotWhenPromptDoesNotSupportCast() {
        CastSnapshotSelector selector = (userId, diaryText) -> {
            throw new AssertionError("후보를 고르면 안 됩니다.");
        };
        claimService = createClaimService(selector);
        stubNewClaim(createPrompt());

        claimService.enqueue(createCommand("민지랑 놀았다."), true);

        ArgumentCaptor<DiaryGeneration> generationCaptor = ArgumentCaptor.forClass(DiaryGeneration.class);
        verify(diaryGenerationRepository).saveAndFlush(generationCaptor.capture());
        assertThat(generationCaptor.getValue().getCastSnapshot()).isEmpty();
    }

    private void stubNewClaim(GenerationPrompt prompt) {
        when(diaryGenerationRepository.findByIdempotencyKeyForUpdate(IDEMPOTENCY_KEY)).thenReturn(Optional.empty());
        when(generationPromptRepository.findFirstByOrderByIdDesc()).thenReturn(Optional.of(prompt));
        when(diaryRepository.save(any(Diary.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(diaryGenerationRepository.saveAndFlush(any(DiaryGeneration.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    private DiaryCreationClaimService createClaimService(CastSnapshotSelector selector) {
        return new DiaryCreationClaimService(
                diaryRepository,
                generationPromptRepository,
                diaryGenerationRepository,
                completionService,
                requestFingerprintGenerator,
                sourceTextCipher,
                new DiarySourceTextWriteProperties(true),
                Clock.fixed(NOW, ZoneOffset.UTC),
                new GenerationLifecycleProperties(
                        Duration.ofMinutes(30), Duration.ofMinutes(1), Duration.ofSeconds(120), Duration.ofSeconds(5)
                ),
                admissionLock,
                new GenerationWorkerProperties(1, Duration.ofSeconds(5)),
                queueMetrics,
                selector
        );
    }

    private CreateDiaryCommand createCommand(String sourceText) {
        return new CreateDiaryCommand(USER_ID, DIARY_DATE, sourceText, IDEMPOTENCY_KEY);
    }

    private DiaryGeneration createGeneration(CreateDiaryCommand command, Diary diary) {
        GenerateDiaryImageCommand generationCommand = new GenerateDiaryImageCommand(
                command.userId(),
                diary.getId(),
                command.diaryDate(),
                command.sourceText(),
                command.idempotencyKey()
        );
        return DiaryGeneration.start(
                diary.getId(),
                1L,
                command.idempotencyKey(),
                diary.protectRequestFingerprint(
                        DiarySourceTextTestSupport.cipher(), requestFingerprintGenerator.generate(generationCommand)
                )
        );
    }

    private GenerationPrompt createPrompt() {
        GenerationPrompt prompt = org.mockito.Mockito.mock(GenerationPrompt.class);
        when(prompt.getId()).thenReturn(1L);
        return prompt;
    }

    private String fingerprintFor(GenerateDiaryImageCommand command) {
        if (command.diaryText().equals("다른 일기")) {
            return "b".repeat(REQUEST_FINGERPRINT_HEX_LENGTH);
        }
        return "a".repeat(REQUEST_FINGERPRINT_HEX_LENGTH);
    }
}
