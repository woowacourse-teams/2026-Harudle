package com.harudle.event.santavillage.presentation;

import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.event.santavillage.service.SantaVillageService;
import com.harudle.event.santavillage.service.dto.SantaVillageView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Santa Village")
@RestController
@RequestMapping(PublicSantaVillageController.BASE_PATH)
class PublicSantaVillageController {

    static final String BASE_PATH = "/api/v1/public/santa-villages";

    private final SantaVillageService villageService;

    PublicSantaVillageController(SantaVillageService villageService) {
        this.villageService = villageService;
    }

    @Operation(summary = "산타마을 구경", description = "로그인 없이 마을을 조회합니다. 편지 내용은 포함하지 않습니다.")
    @ApiErrorResponses({
            ErrorType.VALIDATION_ERROR,
            ErrorType.SANTA_VILLAGE_NOT_FOUND
    })
    @GetMapping("/{villageId}")
    public SantaVillageView get(@PathVariable UUID villageId) {
        return villageService.get(villageId);
    }
}
