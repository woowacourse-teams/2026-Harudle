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
        @Schema(description = "자유롭게 쓴 외형 설명, 150자 이하. 사람은 비우면 기본 모습으로 그리며 반려동물은 필수입니다.",
                example = "검은 단발에 동그란 안경, 주로 회색 후드티에 청바지")
        String appearance
) {

    CharacterCommand toCommand() {
        return new CharacterCommand(role, name, aliases, appearance);
    }
}
