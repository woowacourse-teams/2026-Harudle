package com.harudle.feed.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.search.service.FeedSearchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Feed")
@RestController
@RequestMapping(FeedController.BASE_PATH)
@ConditionalOnProperty(prefix = "harudle.search.api", name = "enabled", havingValue = "true")
class FeedSearchController {

    private final FeedSearchService searchService;
    private final AuthenticatedUserIdResolver userIds;
    private final FeedResponseAssembler responseAssembler;

    FeedSearchController(FeedSearchService searchService, AuthenticatedUserIdResolver userIds,
            FeedResponseAssembler responseAssembler) {
        this.searchService = searchService;
        this.userIds = userIds;
        this.responseAssembler = responseAssembler;
    }

    @Operation(summary = "공개 피드 검색",
            description = "그림 내용과 글자로 공개 피드를 찾습니다. 로그인 없이 쓸 수 있으며 다음 페이지 없이 위 size개를 돌려줍니다.")
    @ApiErrorResponses({
            ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED, ErrorType.SEARCH_UNAVAILABLE,
            ErrorType.IMAGE_STORAGE_ERROR, ErrorType.PROFILE_IMAGE_STORAGE_ERROR
    })
    @GetMapping("/search")
    FeedPageResponse search(
            Authentication authentication,
            @RequestParam @NotBlank @Size(max = 50) String q,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size
    ) {
        UUID viewerId = userIds.resolveOptional(authentication).orElse(null);
        return responseAssembler.toResponse(searchService.search(viewerId, q, size));
    }
}
