package com.harudle.event.santavillage.presentation;

import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import com.harudle.event.santavillage.service.SantaVillageLetterService;
import com.harudle.event.santavillage.service.SantaVillagePhotoService;
import com.harudle.event.santavillage.service.SantaVillageService;
import com.harudle.event.santavillage.service.dto.Mailbox;
import com.harudle.event.santavillage.service.dto.SantaVillageView;
import com.harudle.event.santavillage.service.dto.SentLetter;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@Validated
@Tag(name = "Santa Village")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping(SantaVillageController.BASE_PATH)
class SantaVillageController {

    static final String BASE_PATH = "/api/v1/santa-villages";

    private final SantaVillageService villageService;
    private final SantaVillageLetterService letterService;
    private final SantaVillagePhotoService photoService;
    private final AuthenticatedUserIdResolver authenticatedUserIdResolver;

    SantaVillageController(
            SantaVillageService villageService,
            SantaVillageLetterService letterService,
            SantaVillagePhotoService photoService,
            AuthenticatedUserIdResolver authenticatedUserIdResolver
    ) {
        this.villageService = villageService;
        this.letterService = letterService;
        this.photoService = photoService;
        this.authenticatedUserIdResolver = authenticatedUserIdResolver;
    }

    @Operation(summary = "산타마을 만들기", description = "편지가 모이는 곳을 골라 내 마을을 만듭니다. 회원 한 명에 마을 하나입니다.")
    @ApiResponses(@ApiResponse(responseCode = "201", description = "마을 생성 완료"))
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED})
    @PostMapping
    public ResponseEntity<SantaVillageView> create(
            Authentication authentication,
            @Valid @RequestBody CreateSantaVillageRequest request
    ) {
        UUID ownerUserId = authenticatedUserIdResolver.resolve(authentication);
        SantaVillageView village = villageService.create(ownerUserId, request.main());
        URI location = URI.create(PublicSantaVillageController.BASE_PATH + "/" + village.villageId());
        return ResponseEntity.created(location).body(village);
    }

    @Operation(summary = "내 산타마을 조회", description = "내 마을과 친구들이 놓은 조각을 조회합니다.")
    @ApiErrorResponses(ErrorType.UNAUTHORIZED)
    @GetMapping("/me")
    public SantaVillageView getMine(Authentication authentication) {
        return villageService.getMine(authenticatedUserIdResolver.resolve(authentication));
    }

    @Operation(
            summary = "내 산타마을 편집",
            description = "편지가 모이는 곳을 바꾸거나 친구 조각과 처음 조각을 옮깁니다. 친구 조각은 지울 수 없습니다. "
                    + "처음 조각은 보낸 열쇠의 자리만 덮어쓰고 보내지 않은 열쇠는 그대로 둡니다."
    )
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED})
    @PatchMapping("/me")
    public SantaVillageView updateMine(
            Authentication authentication,
            @Valid @RequestBody UpdateSantaVillageRequest request
    ) {
        return villageService.updateMine(
                authenticatedUserIdResolver.resolve(authentication),
                request.main(),
                request.placementsByLetter(),
                request.movedScenery()
        );
    }

    @Operation(
            summary = "산타마을에 편지 보내기",
            description = "완성된 내 네컷만화를 편지로 보내고 조각 하나를 마을에 놓습니다. "
                    + "같은 생성으로 다시 보내면 처음 만든 편지를 그대로 돌려줍니다. "
                    + "같은 마을에는 한국 시간으로 하루에 한 통만 보낼 수 있고, "
                    + "오늘 이미 보냈으면 409 SANTA_VILLAGE_DAILY_LETTER_LIMIT입니다."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "편지 보내기 완료"),
            @ApiResponse(responseCode = "200", description = "같은 생성으로 먼저 보낸 편지 반환")
    })
    @ApiErrorResponses({ErrorType.VALIDATION_ERROR, ErrorType.UNAUTHORIZED})
    @PostMapping("/{villageId}/letters")
    public ResponseEntity<SentLetterResponse> sendLetter(
            Authentication authentication,
            @PathVariable UUID villageId,
            @Valid @RequestBody SendLetterRequest request
    ) {
        SentLetter sent = letterService.send(
                authenticatedUserIdResolver.resolve(authentication),
                villageId,
                request.senderName(),
                request.generationId(),
                request.piece()
        );
        SentLetterResponse response = new SentLetterResponse(sent.piece().letterId(), sent.piece());
        return ResponseEntity.status(sent.created() ? HttpStatus.CREATED : HttpStatus.OK).body(response);
    }

    @Operation(
            summary = "산타마을에 오늘 편지를 보낼 수 있는지 조회",
            description = "만화를 그리기 전에 하루 한 통 제한에 걸리는지 확인합니다. "
                    + "canSendToday는 오늘(한국 시간) 이 마을에 아직 편지를 보내지 않았는지만 뜻합니다. "
                    + "자기 마을, 차단, 마감, 300통 상한은 따지지 않고 편지를 보낼 때 거절합니다. "
                    + "친구가 일기를 지운 편지는 세지 않습니다. 마을이 없으면 404 SANTA_VILLAGE_NOT_FOUND입니다."
    )
    @ApiErrorResponses(ErrorType.UNAUTHORIZED)
    @GetMapping("/{villageId}/letter-allowance")
    public LetterAllowanceResponse getLetterAllowance(Authentication authentication, @PathVariable UUID villageId) {
        return new LetterAllowanceResponse(
                letterService.canSendToday(authenticatedUserIdResolver.resolve(authentication), villageId));
    }

    @Operation(
            summary = "내 산타마을 편지함",
            description = "받은 편지를 최신순으로 조회합니다. 개봉 시각 전에는 title을 null로 돌려주고 "
                    + "네컷만화 이미지 주소를 만들지 않습니다. "
                    + "이미지 주소를 만들지 못한 편지는 comic 없이 돌려줍니다."
    )
    @ApiErrorResponses(ErrorType.UNAUTHORIZED)
    @GetMapping("/me/letters")
    public Mailbox getMailbox(Authentication authentication) {
        return letterService.getMailbox(authenticatedUserIdResolver.resolve(authentication));
    }

    @Operation(summary = "산타마을 편지 읽음 표시", description = "지금까지 받은 편지를 모두 읽음으로 바꿉니다.")
    @ApiResponses(@ApiResponse(responseCode = "204", description = "읽음 표시 완료"))
    @ApiErrorResponses(ErrorType.UNAUTHORIZED)
    @PostMapping("/me/letters/seen")
    public ResponseEntity<Void> markAllSeen(Authentication authentication) {
        letterService.markAllSeen(authenticatedUserIdResolver.resolve(authentication));
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "산타마을 사진 올리기",
            description = "기기에서 만든 마을 사진(JPEG, 8MB 이하)을 multipart/form-data의 photo로 올리고 "
                    + "앱 갤러리 저장에 쓸 짧은 조회 주소를 받습니다. 사진은 하루 뒤 저장소에서 지워집니다."
    )
    @ApiResponses(@ApiResponse(responseCode = "201", description = "사진 저장 완료"))
    @ApiErrorResponses(ErrorType.UNAUTHORIZED)
    @PostMapping(value = "/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<SantaVillagePhotoResponse> uploadPhoto(
            Authentication authentication,
            @RequestPart(name = "photo", required = false) MultipartFile photo
    ) {
        ImageAccessUrl url = photoService.upload(authenticatedUserIdResolver.resolve(authentication), photo);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new SantaVillagePhotoResponse(url.url(), url.expiresAt()));
    }
}
