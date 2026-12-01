package com.harudle.character.presentation;

import com.harudle.character.domain.AppearanceStatus;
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
        @Schema(description = "사용자가 쓴 외형 설명. 없으면 null") String appearance,
        @Schema(description = "외형 반영 상태. NONE: 설명 없음, PENDING: 변환 대기, APPLIED: 그림에 반영, "
                + "REJECTED: 그릴 수 없어 기본 모습으로 그림")
        AppearanceStatus appearanceStatus,
        @Schema(description = "외형 설명에서 빠진 내용이나 반영하지 못한 이유. 없으면 null")
        String appearanceNote,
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
                character.getAppearanceText(),
                character.getAppearanceStatus(),
                character.getAppearanceNote(),
                character.getVersion(),
                character.getCreatedAt(),
                character.getUpdatedAt()
        );
    }
}
