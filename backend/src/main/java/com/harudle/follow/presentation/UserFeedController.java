package com.harudle.follow.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.common.validation.CanonicalUuidParser;
import com.harudle.feed.presentation.FeedPageResponse;
import com.harudle.feed.presentation.FeedResponseAssembler;
import com.harudle.follow.service.FollowReadService;
import com.harudle.observability.RequestOperationTimings;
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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Feed")
@SecurityRequirement(name = "bearerAuth")
class UserFeedController {
    private final FollowReadService reads;
    private final AuthenticatedUserIdResolver userIds;
    private final FeedResponseAssembler assembler;

    UserFeedController(FollowReadService reads, AuthenticatedUserIdResolver userIds, FeedResponseAssembler assembler) {
        this.reads = reads;
        this.userIds = userIds;
        this.assembler = assembler;
    }

    @Operation(summary = "회원 공개 피드 조회", description = "선택한 회원의 공개 피드만 게시 최신순으로 조회합니다.")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED, ErrorType.FOLLOW_TARGET_NOT_FOUND,
            ErrorType.INVALID_CURSOR, ErrorType.CATEGORY_NOT_FOUND})
    @GetMapping("/api/v1/users/{userId}/feeds")
    ResponseEntity<FeedPageResponse> getFeeds(Authentication authentication,
            @Parameter(schema = @Schema(type = "string", format = "uuid")) @PathVariable String userId,
            @RequestParam(required = false) @Nullable String cursor,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        UUID viewerId = userIds.resolve(authentication);
        UUID authorId = CanonicalUuidParser.parse(userId)
                .orElseThrow(() -> new ConstraintViolationException("회원 ID의 형식이 올바르지 않습니다.", Set.of()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(assembler.toResponse(RequestOperationTimings.measure(RequestOperationTimings.Operation.FEED_QUERY,
                        () -> reads.feeds(viewerId, authorId, cursor, size))));
    }
}
