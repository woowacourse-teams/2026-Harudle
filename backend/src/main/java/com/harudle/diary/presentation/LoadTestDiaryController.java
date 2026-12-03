package com.harudle.diary.presentation;

import com.harudle.auth.domain.UserRole;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.validation.IdempotencyKeyParser;
import com.harudle.diary.service.LoadTestDiaryCreationService;
import com.harudle.diary.service.dto.CreateDiaryCommand;
import com.harudle.generation.loadtest.LoadTestAiStub;
import io.swagger.v3.oas.annotations.Hidden;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Hidden
@RestController
@ConditionalOnProperty(name = "DEPLOY_ENV", havingValue = "dev")
@ConditionalOnProperty(name = "harudle.generation.adapters.enabled", havingValue = "true")
@RequestMapping("/api/v1/load-test")
class LoadTestDiaryController {

    private final LoadTestDiaryCreationService diaryCreationService;
    private final AuthenticatedUserIdResolver authenticatedUserIdResolver;
    private final DiaryResponseAssembler responseAssembler;
    private final UserRepository users;
    private final String pushSender;
    private final boolean pushEnabled;
    private final long likeDigestWindowSeconds;

    LoadTestDiaryController(
            LoadTestDiaryCreationService diaryCreationService,
            AuthenticatedUserIdResolver authenticatedUserIdResolver,
            DiaryResponseAssembler responseAssembler,
            UserRepository users,
            @Value("${harudle.push.sender.mode:fcm}") String pushSender,
            @Value("${harudle.push.fcm.enabled:false}") boolean pushEnabled,
            @Value("${harudle.push.like-digest.window:10m}") Duration likeDigestWindow
    ) {
        this.diaryCreationService = diaryCreationService;
        this.authenticatedUserIdResolver = authenticatedUserIdResolver;
        this.responseAssembler = responseAssembler;
        this.users = users;
        // 푸시 부하 테스트가 실제 FCM 발송 중인 서버에 기기를 등록하지 않도록 발송 방식을 알려 준다.
        this.pushSender = pushSender.trim().toLowerCase(Locale.ROOT);
        this.pushEnabled = pushEnabled;
        // 묶음 시간이 시험 시간보다 길면 좋아요 알림이 시험 중에 나가지 않으므로 함께 알려 준다.
        this.likeDigestWindowSeconds = likeDigestWindow.toSeconds();
    }

    @GetMapping("/ai-stub")
    ResponseEntity<Status> status() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Status("dev", LoadTestAiStub.DELAY.toMillis(), "test-image", "real",
                        "db-queue", pushSender, pushEnabled, likeDigestWindowSeconds));
    }

    @PostMapping("/diaries")
    ResponseEntity<CreateDiaryResponse> create(
            Authentication authentication,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateDiaryRequest request
    ) {
        var userId = authenticatedUserIdResolver.resolve(authentication);
        boolean testMember = users.findById(userId).filter(user -> !user.isDeleted()
                && user.getRole() == UserRole.USER && user.getPrimaryEmail() != null
                && user.getPrimaryEmail().matches("(?:[0-9]{1,3}|1[01][0-9]{2})@[0-9a-f]{32}\\.loadtest\\.invalid")).isPresent();
        if (!testMember) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        var result = diaryCreationService.create(new CreateDiaryCommand(
                userId, request.diaryDate(), request.sourceText(),
                IdempotencyKeyParser.parse(idempotencyKey)
        ));
        var response = responseAssembler.toCreateResponse(result);
        if (!result.newlyCreated()) {
            return ResponseEntity.ok(response);
        }
        return ResponseEntity.accepted()
                .location(URI.create(DiaryController.BASE_PATH + "/" + result.id()))
                .body(response);
    }

    record Status(String environment, long delayMs, String output, String storage, String execution,
                  String pushSender, boolean pushEnabled, long likeDigestWindowSeconds) {}
}
