package com.harudle.dailytopic.presentation;

import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.dailytopic.service.DailyTopicRegistrationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Daily Topic", description = "외부 자동화의 추천 주제 등록")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/v1/internal/daily-topics")
class DailyTopicController {

    private final DailyTopicRegistrationService service;

    DailyTopicController(DailyTopicRegistrationService service) {
        this.service = service;
    }

    @Operation(summary = "날짜별 추천 주제 등록",
            description = "회원 Access Token이 아닌 등록 전용 토큰을 Bearer로 보냅니다. "
                    + "한국 시간으로 해당 날짜 오후 8시 전까지 등록할 수 있으며, 등록한 주제는 덮어쓰지 않습니다. "
                    + "같은 날짜에 같은 내용을 다시 보내면 200, 다른 내용을 보내면 409를 반환합니다.")
    @ApiResponse(responseCode = "201", description = "추천 주제 등록 완료")
    @ApiResponse(responseCode = "200", description = "같은 내용이 이미 등록됨")
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED,
            ErrorType.DAILY_TOPIC_ALREADY_REGISTERED, ErrorType.DAILY_TOPIC_REGISTRATION_CLOSED})
    @PutMapping("/{date}")
    ResponseEntity<DailyTopicResponse> register(@PathVariable LocalDate date,
            @Valid @RequestBody RegisterDailyTopicRequest request) {
        boolean created = service.register(date, request.topic(), request.message());
        return ResponseEntity.status(created ? HttpStatus.CREATED : HttpStatus.OK)
                .cacheControl(CacheControl.noStore())
                .body(new DailyTopicResponse(date, request.topic(), request.message()));
    }
}
