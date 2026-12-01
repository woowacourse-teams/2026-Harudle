package com.harudle.character.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.harudle.character.config.CharacterGenerationProperties;
import com.harudle.character.domain.CharacterAppearance;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import com.harudle.character.repository.UserCharacterRepository;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CharacterCastCandidateSelectorTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final CharacterAppearance HUMAN = new CharacterAppearance(
            HairStyle.HIGH_PONYTAIL, HairColor.BLACK, null, null, null, null, List.of(), null
    );

    @Test
    @DisplayName("주인공은 항상 넣고 다른 캐릭터는 이름이나 별칭이 처음 나온 순서로 넣는다")
    void selectProtagonistAndMentionedCharacters() {
        UserCharacter minji = character(CharacterRole.FRIEND, "민지", List.of("민지랑"));
        UserCharacter doyun = character(CharacterRole.FRIEND, "도윤", List.of("도윤이"));
        UserCharacter jiwoo = character(CharacterRole.PROTAGONIST, "지우", List.of("나"));
        UserCharacter absent = character(CharacterRole.FAMILY, "엄마", List.of());

        List<CastCandidate> candidates = CharacterCastCandidateSelector.selectCandidates(
                List.of(minji, doyun, jiwoo, absent),
                "도윤이가 먼저 왔고 민지랑 셋이서 농구를 했다."
        );

        assertThat(candidates).extracting(CastCandidate::ref).containsExactly("c1", "c2", "c3");
        assertThat(candidates).extracting(CastCandidate::name).containsExactly("지우", "도윤", "민지");
        assertThat(candidates.getFirst().relation()).isEqualTo("protagonist");
        assertThat(candidates.get(2).aliases()).containsExactly("민지랑");
    }

    @Test
    @DisplayName("후보에는 표현 사전으로 만든 외형, 머리와 기본 의상을 담는다")
    void fillPromptDescription() {
        UserCharacter pet = new UserCharacter(USER_ID, CharacterRole.PET, "콩이", List.of(),
                CharacterAppearance.pet(PetSpecies.MALTESE, PetColor.WHITE, ClothingColor.PINK), null);
        UserCharacter friend = character(CharacterRole.FRIEND, "민지", List.of());

        List<CastCandidate> candidates = CharacterCastCandidateSelector.selectCandidates(List.of(pet, friend), "콩이랑 민지");

        assertThat(candidates.getFirst().relation()).isEqualTo("pet");
        assertThat(candidates.getFirst().appearance()).startsWith("nonhuman: white small Maltese dog");
        assertThat(candidates.getFirst().hair()).isNull();
        assertThat(candidates.get(1).appearance()).isEqualTo("human-form");
        assertThat(candidates.get(1).hair()).isEqualTo("long high ponytail, black hair");
    }

    @Test
    @DisplayName("후보는 최대 8명까지 고른다")
    void limitCandidateCount() {
        List<UserCharacter> characters = IntStream.rangeClosed(1, 9)
                .mapToObj(index -> character(CharacterRole.FRIEND, "친구" + index, List.of()))
                .toList();
        String diary = IntStream.rangeClosed(1, 9).mapToObj(index -> "친구" + index).reduce("", String::concat);

        List<CastCandidate> candidates = CharacterCastCandidateSelector.selectCandidates(characters, diary);

        assertThat(candidates).hasSize(8);
        assertThat(candidates.getLast().ref()).isEqualTo("c8");
    }

    @Test
    @DisplayName("등록 캐릭터가 없거나 언급되지 않으면 빈 목록을 반환한다")
    void selectNothing() {
        assertThat(CharacterCastCandidateSelector.selectCandidates(List.of(), "혼자 산책했다.")).isEmpty();
        assertThat(CharacterCastCandidateSelector.selectCandidates(
                List.of(character(CharacterRole.FRIEND, "민지", List.of())), "혼자 산책했다.")).isEmpty();
    }

    private static UserCharacter character(CharacterRole role, String name, List<String> aliases) {
        return new UserCharacter(USER_ID, role, name, aliases, HUMAN, null);
    }

    @Test
    @DisplayName("일기 생성 연결이 꺼져 있으면 접수용 후보 스냅샷을 만들지 않는다")
    void selectSnapshotOnlyWhenGenerationEnabled() {
        UserCharacterRepository repository = mock(UserCharacterRepository.class);
        UserCharacter minji = character(CharacterRole.FRIEND, "민지", List.of("민지랑"));
        when(repository.findAllByUserId(USER_ID)).thenReturn(List.of(minji));

        var disabled = new CharacterCastCandidateSelector(repository, new CharacterGenerationProperties(false));
        var enabled = new CharacterCastCandidateSelector(repository, new CharacterGenerationProperties(true));

        assertThat(disabled.select(USER_ID, "민지랑 놀았다.")).isEmpty();
        assertThat(enabled.select(USER_ID, "민지랑 놀았다.")).singleElement().satisfies(entry -> {
            assertThat(entry.ref()).isEqualTo("c1");
            assertThat(entry.characterId()).isEqualTo(minji.getId());
            assertThat(entry.name()).isEqualTo("민지");
            assertThat(entry.hair()).isEqualTo("long high ponytail, black hair");
        });
    }
}
