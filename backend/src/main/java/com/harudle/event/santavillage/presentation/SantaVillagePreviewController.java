package com.harudle.event.santavillage.presentation;

import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.event.santavillage.service.SantaVillageService;
import com.harudle.feed.configuration.FeedUrlProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Santa Village")
@RestController
@RequestMapping(PublicSantaVillageController.BASE_PATH)
class SantaVillagePreviewController {

    private static final String IMAGE_PATH = "/preview-image";
    private static final Resource IMAGE = new ClassPathResource("santa-village/preview.jpg");

    private final SantaVillageService villageService;
    private final URI publicOrigin;

    /** 피드 공유 주소와 같은 도메인을 쓴다. 요청의 Host 헤더로 주소를 만들지 않는다. */
    SantaVillagePreviewController(SantaVillageService villageService, FeedUrlProperties feeds) {
        this.villageService = villageService;
        URI base = feeds.publicBaseUrl();
        this.publicOrigin = URI.create(base.getScheme() + "://" + base.getRawAuthority());
    }

    @Operation(summary = "산타마을 공유 미리보기", description = "로그인 없이 마을의 OG 태그를 HTML로 반환합니다. "
            + "브라우저에서는 `/village/{villageId}` 화면으로 이동합니다. 편지 내용은 제공하지 않습니다.")
    @ApiResponse(responseCode = "200", description = "마을별 공유 HTML")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.SANTA_VILLAGE_NOT_FOUND})
    @GetMapping(value = "/{villageId}/preview", produces = MediaType.TEXT_HTML_VALUE)
    ResponseEntity<String> page(@PathVariable UUID villageId) {
        String html = SantaVillagePreviewHtml.render(villageService.get(villageId),
                publicOrigin.resolve("/village/" + villageId),
                publicOrigin.resolve(PublicSantaVillageController.BASE_PATH + IMAGE_PATH));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("Content-Security-Policy", SantaVillagePreviewHtml.contentSecurityPolicy())
                .contentType(new MediaType("text", "html", StandardCharsets.UTF_8)).body(html);
    }

    @Operation(summary = "산타마을 공유 미리보기 이미지", description = "모든 마을이 함께 쓰는 고정 OG 이미지입니다.")
    @ApiResponse(responseCode = "200", description = "1200×630 JPEG 이미지")
    @GetMapping(value = IMAGE_PATH, produces = MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<Resource> image() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePublic())
                .contentType(MediaType.IMAGE_JPEG).body(IMAGE);
    }
}
