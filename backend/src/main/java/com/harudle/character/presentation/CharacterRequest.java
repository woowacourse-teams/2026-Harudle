package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterRole;
import com.harudle.character.service.CharacterCommand;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;

@Schema(description = "캐릭터 등록 요청")
public record CharacterRequest(
        @NotNull(message = "캐릭터 관계는 필수입니다.") CharacterRole role,
        @NotBlank(message = "캐릭터 이름은 필수입니다.") String name,
        @Schema(description = "일기에서 이 캐릭터를 부르는 다른 표현, 최대 10개") List<String> aliases,
        @NotNull(message = "캐릭터 외형은 필수입니다.") CharacterAppearancePayload appearance,
        @Schema(description = "선택지에 없는 추가 특징, 50자 이하") String extraDescription
) {

    CharacterCommand toCommand() {
        return new CharacterCommand(role, name, aliases, appearance.toDomain(), extraDescription);
    }
}
