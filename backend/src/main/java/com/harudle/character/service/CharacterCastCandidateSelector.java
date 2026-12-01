package com.harudle.character.service;

import com.harudle.character.domain.CharacterPromptDescription;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.repository.UserCharacterRepository;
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
public class CharacterCastCandidateSelector {

    private final UserCharacterRepository repository;

    public CharacterCastCandidateSelector(UserCharacterRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<CastCandidate> select(UUID userId, String diaryText) {
        return select(repository.findAllByUserId(userId), diaryText);
    }

    static List<CastCandidate> select(List<UserCharacter> characters, String diaryText) {
        List<Match> matches = new ArrayList<>();
        for (UserCharacter character : characters) {
            if (character.getRole() == CharacterRole.PROTAGONIST) {
                matches.add(new Match(character, -1));
                continue;
            }
            firstIndex(character, diaryText).ifPresent(index -> matches.add(new Match(character, index)));
        }
        matches.sort(Comparator.comparingInt(Match::index));
        List<CastCandidate> candidates = new ArrayList<>();
        for (Match match : matches) {
            if (candidates.size() == StoryboardCastContext.MAX_CANDIDATE_COUNT) {
                break;
            }
            candidates.add(toCandidate("c" + (candidates.size() + 1), match.character()));
        }
        return List.copyOf(candidates);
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
