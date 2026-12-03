package com.harudle.follow.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.common.validation.CanonicalUuidParser;
import com.harudle.follow.service.FollowWriteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.ConstraintViolationException;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/{userId}/follow")
@Tag(name = "Follow", description = "회원 팔로우와 팔로우 관계 조회")
@SecurityRequirement(name = "bearerAuth")
class FollowWriteController {
    private final FollowWriteService service;
    private final AuthenticatedUserIdResolver userIds;

    FollowWriteController(FollowWriteService service, AuthenticatedUserIdResolver userIds) {
        this.service = service;
        this.userIds = userIds;
    }

    @Operation(summary = "회원 팔로우", description = "공개 프로필이 배정된 인증 회원이 대상을 팔로우합니다. "
            + "이미 팔로우한 경우 최초 시각을 유지합니다.")
    @ApiResponse(responseCode = "204", description = "팔로우 완료 또는 이미 팔로우한 대상")
    @ApiErrorResponses({ErrorType.UNAUTHORIZED, ErrorType.VALIDATION_ERROR,
            ErrorType.INVALID_FOLLOW, ErrorType.FOLLOW_TARGET_NOT_FOUND, ErrorType.PUBLIC_PROFILE_NOT_ASSIGNED,
            ErrorType.DATABASE_LOCK_TIMEOUT})
    @PutMapping
    ResponseEntity<Void> follow(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId) {
        service.follow(userIds.resolve(authentication), targetId(userId));
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @Operation(summary = "회원 팔로우 해제", description = "본인이 저장한 방향만 해제합니다. 이미 해제했거나 대상이 탈퇴해도 완료됩니다.")
    @ApiResponse(responseCode = "204", description = "팔로우 해제 완료 또는 팔로우 기록 없음")
    @ApiErrorResponses({ErrorType.UNAUTHORIZED, ErrorType.VALIDATION_ERROR,
            ErrorType.INVALID_FOLLOW, ErrorType.DATABASE_LOCK_TIMEOUT})
    @DeleteMapping
    ResponseEntity<Void> unfollow(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId) {
        service.unfollow(userIds.resolve(authentication), targetId(userId));
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static UUID targetId(String userId) {
        return CanonicalUuidParser.parse(userId)
                .orElseThrow(() -> new ConstraintViolationException("회원 ID의 형식이 올바르지 않습니다.", Set.of()));
    }
}
