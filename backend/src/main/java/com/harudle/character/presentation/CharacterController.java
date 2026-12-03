package com.harudle.character.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.character.service.CharacterRegistrationService;
import com.harudle.character.service.CharacterService;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Character", description = "개인 맞춤 캐릭터")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/v1/me/characters")
class CharacterController {

    private final CharacterService characterService;
    private final CharacterRegistrationService registrationService;
    private final AuthenticatedUserIdResolver userIdResolver;

    CharacterController(
            CharacterService characterService,
            CharacterRegistrationService registrationService,
            AuthenticatedUserIdResolver userIdResolver
    ) {
        this.characterService = characterService;
        this.registrationService = registrationService;
        this.userIdResolver = userIdResolver;
    }

    @Operation(summary = "내 캐릭터 목록 조회", description = "등록한 순서대로 반환합니다.")
    @ApiErrorResponses({ErrorType.UNAUTHORIZED})
    @GetMapping
    List<CharacterResponse> findAll(Authentication authentication) {
        return characterService.findAll(userIdResolver.resolve(authentication)).stream()
                .map(CharacterResponse::from)
                .toList();
    }

    @Operation(
            summary = "캐릭터 등록",
            description = "회원당 최대 8명, 주인공은 1명까지 등록합니다. 이름과 별칭은 다른 캐릭터와 겹칠 수 없습니다. "
                    + "외형 설명은 저장할 때 그림용으로 변환하며, 변환하지 못하면 PENDING으로 남습니다."
    )
    @ApiErrorResponses({
            ErrorType.UNAUTHORIZED,
            ErrorType.INVALID_CURRENT_USER,
            ErrorType.VALIDATION_ERROR,
            ErrorType.CHARACTER_LIMIT_EXCEEDED,
            ErrorType.CHARACTER_NAME_ALREADY_USED,
            ErrorType.CHARACTER_PROTAGONIST_ALREADY_EXISTS
    })
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    CharacterResponse create(Authentication authentication, @Valid @RequestBody CharacterRequest request) {
        return CharacterResponse.from(
                registrationService.create(userIdResolver.resolve(authentication), request.toCommand())
        );
    }

    @Operation(
            summary = "캐릭터 전체 수정",
            description = "조회한 version을 함께 보냅니다. 외형 설명이 바뀌면 다시 변환하며, 변환하지 못하면 PENDING으로 남습니다."
    )
    @ApiErrorResponses({
            ErrorType.UNAUTHORIZED,
            ErrorType.INVALID_CURRENT_USER,
            ErrorType.VALIDATION_ERROR,
            ErrorType.CHARACTER_NOT_FOUND,
            ErrorType.CHARACTER_NAME_ALREADY_USED,
            ErrorType.CHARACTER_PROTAGONIST_ALREADY_EXISTS,
            ErrorType.CHARACTER_VERSION_CONFLICT
    })
    @PutMapping("/{characterId}")
    CharacterResponse update(
            Authentication authentication,
            @PathVariable UUID characterId,
            @Valid @RequestBody UpdateCharacterRequest request
    ) {
        return CharacterResponse.from(registrationService.update(
                userIdResolver.resolve(authentication), characterId, request.version(), request.toCommand()
        ));
    }

    @Operation(summary = "캐릭터 삭제")
    @ApiErrorResponses({ErrorType.UNAUTHORIZED, ErrorType.CHARACTER_NOT_FOUND})
    @DeleteMapping("/{characterId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Authentication authentication, @PathVariable UUID characterId) {
        characterService.delete(userIdResolver.resolve(authentication), characterId);
    }
}
