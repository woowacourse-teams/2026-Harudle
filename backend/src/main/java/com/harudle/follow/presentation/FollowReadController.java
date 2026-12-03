package com.harudle.follow.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.common.validation.CanonicalUuidParser;
import com.harudle.follow.query.FollowDirection;
import com.harudle.follow.service.FollowReadService;
import com.harudle.follow.service.FollowReadService.FollowPageResult;
import com.harudle.follow.service.FollowReadService.UserProfileResult;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/users/{userId}")
@Tag(name = "Follow", description = "회원 프로필과 팔로우 관계")
@SecurityRequirement(name = "bearerAuth")
class FollowReadController {
    private final FollowReadService service;
    private final AuthenticatedUserIdResolver userIds;

    FollowReadController(FollowReadService service, AuthenticatedUserIdResolver userIds) {
        this.service = service;
        this.userIds = userIds;
    }

    @Operation(summary = "회원 공개 프로필과 팔로우 수 조회",
            description = "로그인한 회원에게 표시할 수 있는 팔로워와 팔로잉만 집계합니다.")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED, ErrorType.FOLLOW_TARGET_NOT_FOUND,
            ErrorType.PROFILE_IMAGE_STORAGE_ERROR})
    @GetMapping("/profile")
    ResponseEntity<UserProfileResult> profile(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.profile(userIds.resolve(authentication), parseUserId(userId)));
    }

    @Operation(summary = "팔로워 목록 조회", description = "조회할 수 있는 팔로워를 최근 팔로우한 순으로 반환합니다.")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED, ErrorType.FOLLOW_TARGET_NOT_FOUND,
            ErrorType.INVALID_CURSOR, ErrorType.PROFILE_IMAGE_STORAGE_ERROR})
    @GetMapping("/followers")
    ResponseEntity<FollowPageResult> followers(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId,
            @RequestParam(required = false) @Nullable String cursor,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return list(authentication, userId, FollowDirection.FOLLOWERS, cursor, size);
    }

    @Operation(summary = "팔로잉 목록 조회", description = "조회할 수 있는 팔로잉을 최근 팔로우한 순으로 반환합니다.")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED, ErrorType.FOLLOW_TARGET_NOT_FOUND,
            ErrorType.INVALID_CURSOR, ErrorType.PROFILE_IMAGE_STORAGE_ERROR})
    @GetMapping("/following")
    ResponseEntity<FollowPageResult> following(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId,
            @RequestParam(required = false) @Nullable String cursor,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return list(authentication, userId, FollowDirection.FOLLOWING, cursor, size);
    }

    private ResponseEntity<FollowPageResult> list(Authentication authentication, String userId,
            FollowDirection direction, @Nullable String cursor, int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.list(userIds.resolve(authentication), parseUserId(userId), direction, cursor, size));
    }

    private static UUID parseUserId(String userId) {
        return CanonicalUuidParser.parse(userId)
                .orElseThrow(() -> new ConstraintViolationException("회원 ID의 형식이 올바르지 않습니다.", Set.of()));
    }
}
