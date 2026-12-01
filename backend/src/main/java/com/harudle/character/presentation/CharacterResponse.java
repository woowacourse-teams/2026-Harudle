package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.ExtraDescriptionStatus;
import com.harudle.character.domain.UserCharacter;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Schema(description = "등록 캐릭터")
public record CharacterResponse(
        UUID id,
        CharacterRole role,
        String name,
        List<String> aliases,
        CharacterAppearancePayload appearance,
        String extraDescription,
        @Schema(description = "추가 특징 반영 상태. NONE: 없음, PENDING: 변환 대기, APPLIED: 그림에 반영, "
                + "REJECTED: 그릴 수 없어 반영하지 않음")
        ExtraDescriptionStatus extraDescriptionStatus,
        @Schema(description = "추가 특징에서 빠진 내용이나 반영하지 못한 이유. 없으면 null")
        String extraDescriptionNote,
        long version,
        Instant createdAt,
        Instant updatedAt
) {

    static CharacterResponse from(UserCharacter character) {
        return new CharacterResponse(
                character.getId(),
                character.getRole(),
                character.getName(),
                character.getAliases(),
                CharacterAppearancePayload.from(character.getAppearance()),
                character.getExtraDescription(),
                character.getExtraDescriptionStatus(),
                character.getExtraDescriptionNote(),
                character.getVersion(),
                character.getCreatedAt(),
                character.getUpdatedAt()
        );
    }
}
