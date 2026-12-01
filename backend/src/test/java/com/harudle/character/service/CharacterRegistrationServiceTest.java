package com.harudle.character.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.harudle.character.domain.CharacterAppearance;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.ExtraDescriptionTranslation;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.character.service.port.CharacterTranslationUnavailableException;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CharacterRegistrationServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final CharacterAppearance HUMAN = new CharacterAppearance(null, null, null, null, null, null,
            List.of(), null);

    private final CharacterService characterService = mock(CharacterService.class);
    private final CharacterDescriptionTranslator translator = mock(CharacterDescriptionTranslator.class);
    private final CharacterRegistrationService registrationService =
            new CharacterRegistrationService(characterService, translator);

    @Test
    @DisplayName("추가 특징이 있으면 저장 후 변환하고 원문과 함께 결과를 저장한다")
    void translateAfterSaving() {
        CharacterCommand command = command("별 귀걸이");
        UserCharacter saved = character("별 귀걸이");
        UserCharacter translated = character("별 귀걸이");
        ExtraDescriptionTranslation translation = new ExtraDescriptionTranslation(true, "star earrings", null);
        when(characterService.create(USER_ID, command)).thenReturn(saved);
        when(translator.translate("별 귀걸이", false)).thenReturn(translation);
        when(characterService.applyExtraDescriptionTranslation(USER_ID, saved.getId(), "별 귀걸이", translation))
                .thenReturn(translated);

        assertThat(registrationService.create(USER_ID, command)).isSameAs(translated);
    }

    @Test
    @DisplayName("추가 특징이 없으면 변환하지 않는다")
    void skipTranslationWithoutExtraDescription() {
        CharacterCommand command = command(null);
        UserCharacter saved = character(null);
        when(characterService.create(USER_ID, command)).thenReturn(saved);

        assertThat(registrationService.create(USER_ID, command)).isSameAs(saved);
        verify(translator, never()).translate(anyString(), anyBoolean());
    }

    @Test
    @DisplayName("변환할 수 없으면 저장한 캐릭터를 그대로 반환하고 변환 대기로 남긴다")
    void keepPendingWhenTranslationUnavailable() {
        CharacterCommand command = command("별 귀걸이");
        UserCharacter saved = character("별 귀걸이");
        when(characterService.create(USER_ID, command)).thenReturn(saved);
        when(translator.translate("별 귀걸이", false))
                .thenThrow(new CharacterTranslationUnavailableException("timeout", new RuntimeException()));

        assertThat(registrationService.create(USER_ID, command)).isSameAs(saved);
        assertThat(saved.needsExtraDescriptionTranslation()).isTrue();
        verify(characterService, never()).applyExtraDescriptionTranslation(any(), any(), any(), any());
    }

    @Test
    @DisplayName("변환하는 동안 캐릭터가 삭제되면 저장 당시 상태를 반환한다")
    void returnSavedCharacterWhenDeletedDuringTranslation() {
        CharacterCommand command = command("별 귀걸이");
        UserCharacter saved = character("별 귀걸이");
        when(characterService.update(USER_ID, saved.getId(), 0L, command)).thenReturn(saved);
        when(translator.translate("별 귀걸이", false))
                .thenReturn(new ExtraDescriptionTranslation(true, "star earrings", null));
        when(characterService.applyExtraDescriptionTranslation(eq(USER_ID), eq(saved.getId()), eq("별 귀걸이"), any()))
                .thenThrow(new CharacterNotFoundException());

        assertThat(registrationService.update(USER_ID, saved.getId(), 0L, command)).isSameAs(saved);
    }

    private static CharacterCommand command(String extraDescription) {
        return new CharacterCommand(CharacterRole.FRIEND, "민지", List.of(), HUMAN, extraDescription);
    }

    private static UserCharacter character(String extraDescription) {
        return new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), HUMAN, extraDescription);
    }
}
