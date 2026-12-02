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

import com.harudle.character.domain.AppearanceTranslation;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.exception.CharacterVersionConflictException;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.character.service.port.CharacterTranslationUnavailableException;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CharacterRegistrationServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final String APPEARANCE = "검은 단발, 회색 후드티";
    private static final AppearanceTranslation TRANSLATION =
            new AppearanceTranslation(true, null, "black bob", "gray hoodie", null);

    private final CharacterService characterService = mock(CharacterService.class);
    private final CharacterDescriptionTranslator translator = mock(CharacterDescriptionTranslator.class);
    private final CharacterRegistrationService registrationService =
            new CharacterRegistrationService(characterService, translator);

    @Test
    @DisplayName("외형 설명이 있으면 저장 후 변환하고 원문과 함께 결과를 저장한다")
    void translateAfterSaving() {
        CharacterCommand command = command(APPEARANCE);
        UserCharacter saved = character(APPEARANCE);
        UserCharacter translated = character(APPEARANCE);
        when(characterService.create(USER_ID, command)).thenReturn(saved);
        when(translator.translate(APPEARANCE, false)).thenReturn(TRANSLATION);
        when(characterService.applyAppearanceTranslation(USER_ID, saved.getId(), APPEARANCE, false, TRANSLATION))
                .thenReturn(translated);

        assertThat(registrationService.create(USER_ID, command)).isSameAs(translated);
    }

    @Test
    @DisplayName("외형 설명이 없으면 변환하지 않는다")
    void skipTranslationWithoutAppearance() {
        CharacterCommand command = command(null);
        UserCharacter saved = character(null);
        when(characterService.create(USER_ID, command)).thenReturn(saved);

        assertThat(registrationService.create(USER_ID, command)).isSameAs(saved);
        verify(translator, never()).translate(anyString(), anyBoolean());
    }

    @Test
    @DisplayName("변환할 수 없으면 저장한 캐릭터를 그대로 반환하고 변환 대기로 남긴다")
    void keepPendingWhenTranslationUnavailable() {
        CharacterCommand command = command(APPEARANCE);
        UserCharacter saved = character(APPEARANCE);
        when(characterService.create(USER_ID, command)).thenReturn(saved);
        when(translator.translate(APPEARANCE, false))
                .thenThrow(new CharacterTranslationUnavailableException("timeout", new RuntimeException()));

        assertThat(registrationService.create(USER_ID, command)).isSameAs(saved);
        assertThat(saved.needsAppearanceTranslation()).isTrue();
        verify(characterService, never()).applyAppearanceTranslation(any(), any(), any(), anyBoolean(), any());
    }

    @Test
    @DisplayName("변환하는 동안 캐릭터가 삭제되면 저장 당시 상태를 반환한다")
    void returnSavedCharacterWhenDeletedDuringTranslation() {
        CharacterCommand command = command(APPEARANCE);
        UserCharacter saved = character(APPEARANCE);
        when(characterService.update(USER_ID, saved.getId(), 0L, command)).thenReturn(saved);
        when(translator.translate(APPEARANCE, false)).thenReturn(TRANSLATION);
        when(characterService.applyAppearanceTranslation(eq(USER_ID), eq(saved.getId()), eq(APPEARANCE), eq(false), any()))
                .thenThrow(new CharacterNotFoundException());

        assertThat(registrationService.update(USER_ID, saved.getId(), 0L, command)).isSameAs(saved);
    }

    @Test
    @DisplayName("변환 결과를 저장하는 사이 다른 요청이 먼저 수정해도 이미 끝난 저장은 성공으로 응답하고 변환 대기로 둔다")
    void returnSavedCharacterWhenModifiedDuringTranslation() {
        CharacterCommand command = command(APPEARANCE);
        UserCharacter saved = character(APPEARANCE);
        when(characterService.create(USER_ID, command)).thenReturn(saved);
        when(translator.translate(APPEARANCE, false)).thenReturn(TRANSLATION);
        when(characterService.applyAppearanceTranslation(eq(USER_ID), eq(saved.getId()), eq(APPEARANCE), eq(false), any()))
                .thenThrow(new CharacterVersionConflictException());

        UserCharacter result = registrationService.create(USER_ID, command);

        assertThat(result).isSameAs(saved);
        assertThat(result.needsAppearanceTranslation()).isTrue();
    }

    private static CharacterCommand command(String appearance) {
        return new CharacterCommand(CharacterRole.FRIEND, "민지", List.of(), appearance);
    }

    private static UserCharacter character(String appearance) {
        return new UserCharacter(USER_ID, CharacterRole.FRIEND, "민지", List.of(), appearance);
    }
}
