package com.harudle.character.service;

import com.harudle.character.domain.AppearanceTranslation;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.exception.CharacterVersionConflictException;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.character.service.port.CharacterTranslationUnavailableException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 캐릭터를 저장하고 외형 설명을 영어로 바꾼다.
 *
 * <p>외부 LLM 호출이 DB 트랜잭션과 회원 잠금을 붙잡지 않도록 저장, 변환, 변환 결과 저장을 나눈다.
 * 변환에 실패해도 캐릭터 저장은 유지하며, 외형 설명은 변환 대기 상태로 남아 다음 수정 때 다시 변환한다.
 */
@Service
public class CharacterRegistrationService {

    private static final Logger LOGGER = LoggerFactory.getLogger(CharacterRegistrationService.class);

    private final CharacterService characterService;
    private final CharacterDescriptionTranslator translator;

    public CharacterRegistrationService(CharacterService characterService, CharacterDescriptionTranslator translator) {
        this.characterService = characterService;
        this.translator = translator;
    }

    public UserCharacter create(UUID userId, CharacterCommand command) {
        return translateIfNeeded(userId, characterService.create(userId, command));
    }

    public UserCharacter update(UUID userId, UUID characterId, long expectedVersion, CharacterCommand command) {
        return translateIfNeeded(userId, characterService.update(userId, characterId, expectedVersion, command));
    }

    private UserCharacter translateIfNeeded(UUID userId, UserCharacter character) {
        if (!character.needsAppearanceTranslation()) {
            return character;
        }
        String sourceText = character.getAppearanceText();
        boolean pet = character.getRole().pet();
        AppearanceTranslation translation;
        try {
            translation = translator.translate(sourceText, pet);
        } catch (CharacterTranslationUnavailableException exception) {
            Throwable cause = exception.getCause();
            LOGGER.atWarn()
                    .addKeyValue("event", "character_translation_unavailable")
                    .addKeyValue("exceptionType", cause == null ? "none" : cause.getClass().getSimpleName())
                    .log("event=character_translation_unavailable exceptionType={}",
                            cause == null ? "none" : cause.getClass().getSimpleName());
            return character;
        }
        try {
            return characterService.applyAppearanceTranslation(
                    userId, character.getId(), sourceText, pet, translation
            );
        } catch (CharacterNotFoundException | CharacterVersionConflictException exception) {
            // 변환하는 동안 다른 요청이 캐릭터를 삭제하거나 먼저 수정했다. 저장 요청 자체는 이미 성공했으므로
            // 저장 당시 상태를 반환한다. 변환 결과는 버려지고 외형은 변환 대기로 남아 다음 저장 때 다시 변환한다.
            return character;
        }
    }
}
