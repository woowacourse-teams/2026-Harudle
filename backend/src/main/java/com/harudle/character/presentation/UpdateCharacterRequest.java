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
        @NotNull(message = "캐릭터 외형은 필수입니다.") CharacterAppearancePayload appearance,
        @Schema(description = "선택지에 없는 추가 특징, 50자 이하") String extraDescription,
        @Schema(description = "조회한 캐릭터의 version. 다른 요청이 먼저 수정했으면 409를 반환합니다.")
        @NotNull(message = "캐릭터 version은 필수입니다.") Long version
) {

    CharacterCommand toCommand() {
        return new CharacterCommand(role, name, aliases, appearance.toDomain(), extraDescription);
    }
}
