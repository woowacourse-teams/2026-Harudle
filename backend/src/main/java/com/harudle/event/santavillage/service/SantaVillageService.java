package com.harudle.event.santavillage.service;

import com.harudle.event.santavillage.domain.MainPiece;
import com.harudle.event.santavillage.domain.Placement;
import com.harudle.event.santavillage.domain.SantaVillage;
import com.harudle.event.santavillage.domain.SantaVillageLetter;
import com.harudle.event.santavillage.domain.SantaVillageSchedule;
import com.harudle.event.santavillage.domain.Scenery;
import com.harudle.event.santavillage.domain.VillagePiece;
import com.harudle.event.santavillage.repository.SantaVillageLetterRepository;
import com.harudle.event.santavillage.repository.SantaVillageRepository;
import com.harudle.event.santavillage.service.dto.SantaVillageView;
import com.harudle.event.santavillage.service.exception.SantaVillageAlreadyExistsException;
import com.harudle.event.santavillage.service.exception.SantaVillageLetterNotFoundException;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import com.harudle.profile.service.port.PublicNicknameReader;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class SantaVillageService {

    private final SantaVillageRepository villages;
    private final SantaVillageLetterRepository letters;
    private final PublicNicknameReader nicknames;
    private final SantaVillageSchedule schedule;

    SantaVillageService(
            SantaVillageRepository villages,
            SantaVillageLetterRepository letters,
            PublicNicknameReader nicknames,
            SantaVillageSchedule schedule
    ) {
        this.villages = villages;
        this.letters = letters;
        this.nicknames = nicknames;
        this.schedule = schedule;
    }

    @Transactional
    public SantaVillageView create(UUID ownerUserId, MainPiece main) {
        if (villages.existsByOwnerUserId(ownerUserId)) {
            throw new SantaVillageAlreadyExistsException();
        }
        try {
            return view(villages.saveAndFlush(SantaVillage.create(ownerUserId, main)));
        } catch (DataIntegrityViolationException exception) {
            if (UniqueConstraint.violated(exception, "uq_santa_villages_owner")) {
                throw new SantaVillageAlreadyExistsException();
            }
            throw exception;
        }
    }

    public SantaVillageView get(UUID villageId) {
        return view(villages.findById(villageId).orElseThrow(SantaVillageNotFoundException::new));
    }

    public SantaVillageView getMine(UUID ownerUserId) {
        return view(mine(ownerUserId));
    }

    /** main이 null이면 편지가 모이는 곳을 그대로 둔다. 거절할 수 있는 검사를 모두 마친 뒤에 바꾼다. */
    @Transactional
    public SantaVillageView updateMine(
            UUID ownerUserId,
            MainPiece main,
            Map<UUID, Placement> placements,
            Scenery movedScenery
    ) {
        SantaVillage village = mine(ownerUserId);
        Map<UUID, SantaVillageLetter> movable = placements.isEmpty() ? Map.of() : letters
                .findVisibleByIds(village.getId(), placements.keySet()).stream()
                .collect(Collectors.toMap(SantaVillageLetter::getId, Function.identity()));
        if (movable.size() != placements.size()) {
            throw new SantaVillageLetterNotFoundException();
        }
        village.moveScenery(movedScenery);
        placements.forEach((letterId, placement) -> movable.get(letterId).moveTo(placement));
        if (main != null) {
            village.changeMain(main);
        }
        return view(village);
    }

    private SantaVillage mine(UUID ownerUserId) {
        return villages.findByOwnerUserId(ownerUserId).orElseThrow(SantaVillageNotFoundException::new);
    }

    private SantaVillageView view(SantaVillage village) {
        List<VillagePiece> pieces = letters.findVisibleOldestFirst(village.getId()).stream()
                .map(SantaVillageLetter::toPiece)
                .toList();
        return new SantaVillageView(
                village.getId(),
                nicknames.findNickname(village.getOwnerUserId()).orElse(null),
                village.main(),
                pieces,
                village.scenery(),
                pieces.size(),
                schedule.opensAt(),
                schedule.closesAt()
        );
    }
}
