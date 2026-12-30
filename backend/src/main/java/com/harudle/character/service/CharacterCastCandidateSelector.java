package com.harudle.character.service;

import com.harudle.character.config.CharacterGenerationProperties;
import com.harudle.character.domain.CharacterPromptDescription;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.repository.UserCharacterRepository;
import com.harudle.generation.diary.domain.CastSnapshotEntry;
import com.harudle.generation.diary.service.port.CastSnapshotSelector;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.StoryboardCastContext;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.OptionalInt;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 일기에 등장할 수 있는 등록 캐릭터를 스토리보드 후보로 고른다.
 *
 * <p>주인공은 1인칭 일기에서 이름 없이 등장하므로 항상 넣는다. 다른 캐릭터는 이름이나 별칭이 일기 본문에
 * 나올 때만 넣고, 처음 나온 위치 순서로 최대 {@link StoryboardCastContext#MAX_CANDIDATE_COUNT}명까지 고른다.
 * 최종 연결은 스토리보드 LLM이 문맥으로 판단한다. 후보 참조는 c1부터 순서대로 붙인다.
 */
@Service
public class CharacterCastCandidateSelector implements CastSnapshotSelector {

    private final UserCharacterRepository repository;
    private final boolean generationEnabled;

    public CharacterCastCandidateSelector(
            UserCharacterRepository repository,
            CharacterGenerationProperties generationProperties
    ) {
        this.repository = repository;
        this.generationEnabled = generationProperties.enabled();
    }

    /** 생성 접수에 쓰는 후보 스냅샷이다. 일기 생성 연결이 꺼져 있으면 빈 목록이다. */
    @Override
    @Transactional(readOnly = true)
    public List<CastSnapshotEntry> select(UUID userId, String diaryText) {
        if (!generationEnabled) {
            return List.of();
        }
        List<UserCharacter> selected = selectCharacters(repository.findAllByUserId(userId), diaryText);
        List<CastSnapshotEntry> entries = new ArrayList<>();
        for (int index = 0; index < selected.size(); index++) {
            UserCharacter character = selected.get(index);
            CastCandidate candidate = toCandidate(ref(index), character);
            entries.add(new CastSnapshotEntry(
                    candidate.ref(),
                    character.getId(),
                    character.getVersion() == null ? 0L : character.getVersion(),
                    candidate.name(),
                    candidate.relation(),
                    candidate.aliases(),
                    candidate.appearance(),
                    candidate.defaultOutfit(),
                    candidate.hair()
            ));
        }
        return List.copyOf(entries);
    }

    /** 기능 설정과 관계없이 저장된 캐릭터로 후보를 만든다. 실험과 미리보기에 쓴다. */
    @Transactional(readOnly = true)
    public List<CastCandidate> selectCandidates(UUID userId, String diaryText) {
        return selectCandidates(repository.findAllByUserId(userId), diaryText);
    }

    static List<CastCandidate> selectCandidates(List<UserCharacter> characters, String diaryText) {
        List<UserCharacter> selected = selectCharacters(characters, diaryText);
        List<CastCandidate> candidates = new ArrayList<>();
        for (int index = 0; index < selected.size(); index++) {
            candidates.add(toCandidate(ref(index), selected.get(index)));
        }
        return List.copyOf(candidates);
    }

    private static List<UserCharacter> selectCharacters(List<UserCharacter> characters, String diaryText) {
        List<Match> matches = new ArrayList<>();
        for (UserCharacter character : characters) {
            if (character.getRole() == CharacterRole.PROTAGONIST) {
                matches.add(new Match(character, -1));
                continue;
            }
            firstIndex(character, diaryText).ifPresent(index -> matches.add(new Match(character, index)));
        }
        matches.sort(Comparator.comparingInt(Match::index));
        return matches.stream()
                .limit(StoryboardCastContext.MAX_CANDIDATE_COUNT)
                .map(Match::character)
                .toList();
    }

    private static String ref(int index) {
        return "c" + (index + 1);
    }

    private static OptionalInt firstIndex(UserCharacter character, String diaryText) {
        return character.namesForMatching().stream()
                .mapToInt(diaryText::indexOf)
                .filter(index -> index >= 0)
                .min();
    }

    private static CastCandidate toCandidate(String ref, UserCharacter character) {
        CharacterPromptDescription description = CharacterPromptDescription.from(character);
        return new CastCandidate(
                ref,
                character.getName(),
                character.getRole().relation(),
                character.getAliases(),
                description.appearance(),
                description.defaultOutfit(),
                description.hair()
        );
    }

    private record Match(UserCharacter character, int index) {
    }
}
