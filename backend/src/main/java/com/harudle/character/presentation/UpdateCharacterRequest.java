package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterRole;
import com.harudle.character.service.CharacterCommand;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;

@Schema(description = "캐릭터 전체 수정 요청")
public record UpdateCharacterRequest(
        @NotNull(message = "캐릭터 관계는 필수입니다.") CharacterRole role,
        @NotBlank(message = "캐릭터 이름은 필수입니다.") String name,
        @Schema(description = "일기에서 이 캐릭터를 부르는 다른 표현, 최대 10개") List<String> aliases,
        @Schema(description = "자유롭게 쓴 외형 설명, 150자 이하. 사람은 비우면 기본 모습으로 그리며 반려동물은 필수입니다.")
        String appearance,
        @Schema(description = "조회한 캐릭터의 version. 다른 요청이 먼저 수정했으면 409를 반환합니다.")
        @NotNull(message = "캐릭터 version은 필수입니다.") Long version
) {

    CharacterCommand toCommand() {
        return new CharacterCommand(role, name, aliases, appearance);
    }
}
