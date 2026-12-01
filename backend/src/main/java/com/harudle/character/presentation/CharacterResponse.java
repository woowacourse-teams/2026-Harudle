package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterRole;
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
        @Schema(description = "추가 특징이 그림에 반영되도록 변환되었는지 여부") boolean extraDescriptionApplied,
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
                character.getExtraDescriptionEn() != null,
                character.getVersion(),
                character.getCreatedAt(),
                character.getUpdatedAt()
        );
    }
}
