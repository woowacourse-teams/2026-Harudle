package com.harudle.event.santavillage.service;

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
import com.harudle.event.santavillage.service.exception.SantaVillageComicAlreadySentException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicNotReadyException;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import com.harudle.generation.diary.domain.GenerationStatus;
import com.harudle.generation.diary.repository.DiaryGenerationQueryRepository;
import com.harudle.generation.diary.repository.DiaryGenerationSnapshot;
import com.harudle.generation.diary.repository.DiaryGenerationStatusSnapshot;
import com.harudle.generation.diary.service.port.ImageUrlProvider;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class SantaVillageLetterService {

    private final SantaVillageRepository villages;
    private final SantaVillageLetterRepository letters;
    private final DiaryGenerationQueryRepository generations;
    private final ImageUrlProvider imageUrls;
    private final SantaVillageSchedule schedule;
    private final Clock clock;

    SantaVillageLetterService(
            SantaVillageRepository villages,
            SantaVillageLetterRepository letters,
            DiaryGenerationQueryRepository generations,
            ImageUrlProvider imageUrls,
            SantaVillageSchedule schedule,
            @Qualifier("serviceClock") Clock clock
    ) {
        this.villages = villages;
        this.letters = letters;
        this.generations = generations;
        this.imageUrls = imageUrls;
        this.schedule = schedule;
        this.clock = clock;
    }

    /** 같은 생성으로 다시 보내면 마감이나 상한과 관계없이 먼저 만든 편지를 돌려준다. */
    @Transactional
    public SentLetter send(UUID senderUserId, UUID villageId, String senderName, UUID generationId, LetterPiece piece) {
        SantaVillage village = villages.findByIdForUpdate(villageId).orElseThrow(SantaVillageNotFoundException::new);
        var existing = letters.findByGenerationId(generationId);
        if (existing.isPresent()) {
            return resent(existing.get(), senderUserId, villageId);
        }
        LetterAdmission.check(
                village.getOwnerUserId(),
                senderUserId,
                schedule.isClosed(clock.instant()),
                letters.countByVillageId(villageId)
        );
        UUID diaryId = generations.findStatusSnapshotByIdAndUserId(generationId, senderUserId)
                .filter(generation -> generation.status() == GenerationStatus.SUCCEEDED)
                .map(DiaryGenerationStatusSnapshot::diaryId)
                .orElseThrow(SantaVillageComicNotReadyException::new);
        try {
            SantaVillageLetter letter = letters.saveAndFlush(
                    SantaVillageLetter.create(villageId, senderUserId, senderName, generationId, diaryId, piece));
            return new SentLetter(true, letter.toPiece());
        } catch (DataIntegrityViolationException exception) {
            // 마을 잠금은 같은 마을 안에서만 줄 세운다. 같은 생성을 다른 마을에 동시에 보내면 여기서 막힌다.
            throw new SantaVillageComicAlreadySentException();
        }
    }

    /** 개봉 전에는 이미지 주소를 만들지 않는다. */
    public Mailbox getMailbox(UUID ownerUserId) {
        SantaVillage village = villages.findByOwnerUserId(ownerUserId)
                .orElseThrow(SantaVillageNotFoundException::new);
        List<SantaVillageLetter> received = letters.findAllByVillageIdOrderByCreatedAtDescIdDesc(village.getId());
        boolean opened = schedule.isOpened(clock.instant());
        Map<UUID, DiaryGenerationSnapshot> comicsByDiary = received.isEmpty() ? Map.of() : generations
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
        Set<UUID> activeDiaries = letters.findActiveDiaryIds(diaryIds(received));
        ImageUrlProvider responseUrls = imageUrls.forResponse();
        Map<UUID, MailboxLetter.Comic> comics = new HashMap<>();
        for (SantaVillageLetter letter : received) {
            DiaryGenerationSnapshot comic = comicsByDiary.get(letter.getDiaryId());
            if (comic == null || comic.imageObjectKey() == null || !activeDiaries.contains(letter.getDiaryId())) {
                continue;
            }
            ImageAccessUrl url = responseUrls.createAccessUrl(comic.imageObjectKey());
            comics.put(letter.getId(), new MailboxLetter.Comic(url.url(), url.expiresAt()));
        }
        return comics;
    }

    private static Set<UUID> diaryIds(List<SantaVillageLetter> received) {
        return received.stream().map(SantaVillageLetter::getDiaryId).collect(Collectors.toSet());
    }
}
