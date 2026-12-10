package com.harudle.event.santavillage.service;

import com.harudle.block.service.BlockInteractionPolicy;
import com.harudle.event.santavillage.domain.LetterAdmission;
import com.harudle.event.santavillage.domain.LetterPiece;
import com.harudle.event.santavillage.domain.SantaVillage;
import com.harudle.event.santavillage.domain.SantaVillageLetter;
import com.harudle.event.santavillage.domain.SantaVillageSchedule;
import com.harudle.event.santavillage.repository.SantaVillageLetterRepository;
import com.harudle.event.santavillage.repository.SantaVillageRepository;
import com.harudle.event.santavillage.service.dto.Mailbox;
import com.harudle.event.santavillage.service.dto.MailboxLetter;
import com.harudle.event.santavillage.service.dto.SentLetter;
import com.harudle.event.santavillage.service.exception.SantaVillageBlockedException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicAlreadySentException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicNotReadyException;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import com.harudle.generation.diary.domain.GenerationStatus;
import com.harudle.generation.diary.repository.DiaryGenerationQueryRepository;
import com.harudle.generation.diary.repository.DiaryGenerationSnapshot;
import com.harudle.generation.diary.repository.DiaryGenerationStatusSnapshot;
import com.harudle.generation.diary.service.port.ImageStorageException;
import com.harudle.generation.diary.service.port.ImageStorageException.DiagnosticType;
import com.harudle.generation.diary.service.port.ImageUrlProvider;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class SantaVillageLetterService {

    private static final Logger LOGGER = LoggerFactory.getLogger(SantaVillageLetterService.class);

    private final SantaVillageRepository villages;
    private final SantaVillageLetterRepository letters;
    private final DiaryGenerationQueryRepository generations;
    private final ImageUrlProvider imageUrls;
    private final BlockInteractionPolicy blocks;
    private final SantaVillageSchedule schedule;
    private final Clock clock;

    SantaVillageLetterService(
            SantaVillageRepository villages,
            SantaVillageLetterRepository letters,
            DiaryGenerationQueryRepository generations,
            ImageUrlProvider imageUrls,
            BlockInteractionPolicy blocks,
            SantaVillageSchedule schedule,
            @Qualifier("serviceClock") Clock clock
    ) {
        this.villages = villages;
        this.letters = letters;
        this.generations = generations;
        this.imageUrls = imageUrls;
        this.blocks = blocks;
        this.schedule = schedule;
        this.clock = clock;
    }

    /**
     * 같은 생성으로 다시 보내면 마감이나 상한과 관계없이 먼저 만든 편지를 돌려준다. 차단 관계면 다시 보내도 거절한다.
     * 마을 잠금 뒤에 오늘 보낸 편지를 읽으므로 같은 사람이 동시에 보내도 한 통만 만들어진다.
     */
    @Transactional
    public SentLetter send(UUID senderUserId, UUID villageId, String senderName, UUID generationId, LetterPiece piece) {
        SantaVillage village = villages.findByIdForUpdate(villageId).orElseThrow(SantaVillageNotFoundException::new);
        if (blocks.lockAndIsBlocked(senderUserId, village.getOwnerUserId())) {
            throw new SantaVillageBlockedException();
        }
        var existing = letters.findByGenerationId(generationId);
        if (existing.isPresent()) {
            return resent(existing.get(), senderUserId, villageId);
        }
        LetterAdmission.check(
                village.getOwnerUserId(),
                senderUserId,
                schedule.isClosed(clock.instant()),
                sentToday(senderUserId, villageId),
                letters.countVisible(villageId)
        );
        UUID diaryId = generations.findStatusSnapshotByIdAndUserId(generationId, senderUserId)
                .filter(generation -> generation.status() == GenerationStatus.SUCCEEDED)
                .map(DiaryGenerationStatusSnapshot::diaryId)
                .orElseThrow(SantaVillageComicNotReadyException::new);
        try {
            SantaVillageLetter letter = letters.saveAndFlush(
                    SantaVillageLetter.create(
                            villageId, senderUserId, senderName, generationId, diaryId, piece, clock.instant()));
            return new SentLetter(true, letter.toPiece());
        } catch (DataIntegrityViolationException exception) {
            // 마을 잠금은 같은 마을 안에서만 줄 세운다. 같은 생성을 다른 마을에 동시에 보내면 여기서 막힌다.
            if (UniqueConstraint.violated(exception, "uq_santa_village_letters_generation")) {
                throw new SantaVillageComicAlreadySentException();
            }
            throw exception;
        }
    }

    /** 하루 한 통 제한만 따진다. 자기 마을, 차단, 마감, 상한은 보낼 때 거절한다. */
    public boolean canSendToday(UUID senderUserId, UUID villageId) {
        if (!villages.existsById(villageId)) {
            throw new SantaVillageNotFoundException();
        }
        return !sentToday(senderUserId, villageId);
    }

    public Mailbox getMailbox(UUID ownerUserId) {
        SantaVillage village = villages.findByOwnerUserId(ownerUserId)
                .orElseThrow(SantaVillageNotFoundException::new);
        List<SantaVillageLetter> received = letters.findVisibleNewestFirst(village.getId());
        boolean opened = schedule.isOpened(clock.instant());
        // 개봉 전에는 만화를 읽지 않는다. 제목도 응답에 실리면 개발자 도구로 미리 볼 수 있기 때문이다.
        Map<UUID, DiaryGenerationSnapshot> comicsByDiary = !opened || received.isEmpty() ? Map.of() : generations
                .findSnapshotsByDiaryIdInAndStatus(diaryIds(received), GenerationStatus.SUCCEEDED).stream()
                .collect(Collectors.toMap(DiaryGenerationSnapshot::diaryId, Function.identity()));
        Map<UUID, MailboxLetter.Comic> comics = opened ? signComics(received, comicsByDiary) : Map.of();
        List<MailboxLetter> items = received.stream()
                .map(letter -> {
                    DiaryGenerationSnapshot comic = comicsByDiary.get(letter.getDiaryId());
                    return new MailboxLetter(
                            letter.getId(),
                            letter.getSenderName(),
                            comic == null ? null : comic.title(),
                            letter.getPieceKind(),
                            letter.look(),
                            letter.isNew(),
                            letter.getCreatedAt(),
                            comics.get(letter.getId())
                    );
                })
                .toList();
        return new Mailbox(opened, schedule.opensAt(), items);
    }

    @Transactional
    public void markAllSeen(UUID ownerUserId) {
        SantaVillage village = villages.findByOwnerUserId(ownerUserId)
                .orElseThrow(SantaVillageNotFoundException::new);
        letters.markAllSeen(village.getId(), clock.instant());
    }

    private boolean sentToday(UUID senderUserId, UUID villageId) {
        return LetterAdmission.sentToday(letters.findLastVisibleSentAt(villageId, senderUserId), clock);
    }

    private static SentLetter resent(SantaVillageLetter letter, UUID senderUserId, UUID villageId) {
        if (!letter.getSenderUserId().equals(senderUserId)) {
            throw new SantaVillageComicNotReadyException();
        }
        if (!letter.getVillageId().equals(villageId)) {
            throw new SantaVillageComicAlreadySentException();
        }
        return new SentLetter(false, letter.toPiece());
    }

    private Map<UUID, MailboxLetter.Comic> signComics(
            List<SantaVillageLetter> received,
            Map<UUID, DiaryGenerationSnapshot> comicsByDiary
    ) {
        ImageUrlProvider responseUrls = imageUrls.forResponse();
        Map<UUID, MailboxLetter.Comic> comics = new HashMap<>();
        for (SantaVillageLetter letter : received) {
            DiaryGenerationSnapshot comic = comicsByDiary.get(letter.getDiaryId());
            if (comic == null || comic.imageObjectKey() == null) {
                continue;
            }
            try {
                ImageAccessUrl url = responseUrls.createAccessUrl(comic.imageObjectKey());
                comics.put(letter.getId(), new MailboxLetter.Comic(url.url(), url.expiresAt()));
            } catch (ImageStorageException exception) {
                logComicUnavailable(letter.getId(), exception);
            }
        }
        return comics;
    }

    private static void logComicUnavailable(UUID letterId, ImageStorageException exception) {
        DiagnosticType reason = Objects.requireNonNullElse(exception.diagnosticType(), DiagnosticType.OTHER);
        var event = reason == DiagnosticType.REQUEST_VALIDATION_ERROR ? LOGGER.atError() : LOGGER.atWarn();
        event.log("event=santa_village_comic_url_unavailable failureType={} letterId={}", reason, letterId);
    }

    private static Set<UUID> diaryIds(List<SantaVillageLetter> received) {
        return received.stream().map(SantaVillageLetter::getDiaryId).collect(Collectors.toSet());
    }
}
