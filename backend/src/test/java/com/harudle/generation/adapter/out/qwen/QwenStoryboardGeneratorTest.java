package com.harudle.generation.adapter.out.qwen;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.common.logging.ExternalApiFailure;
import com.harudle.common.logging.ExternalApiLogger;
import com.harudle.generation.adapter.out.gemini.DiaryImagePromptRenderer;
import com.harudle.generation.adapter.out.storyboard.StoryboardJsonCodec;
import com.harudle.generation.adapter.out.storyboard.StoryboardResponseMapper;
import com.harudle.generation.adapter.out.storyboard.StoryboardTestFixtures;
import com.harudle.generation.diary.domain.GenerationErrorCode;
import com.harudle.generation.diary.service.exception.AiGenerationErrorType;
import com.harudle.generation.diary.service.exception.AiGenerationException;
import com.harudle.generation.diary.service.exception.AiProviderFailureType;
import com.harudle.generation.diary.service.port.StoryboardGenerator;
import com.harudle.generation.diary.service.port.StoryboardAttemptContext;
import com.harudle.generation.diary.service.port.StoryboardAttemptContext.CancellationReason;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import okhttp3.Call;
import okhttp3.MediaType;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okio.Timeout;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

class QwenStoryboardGeneratorTest {

    private static final String KEY = "sk-sp-test-key.with+ascii==";
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final Call.Factory calls = mock(Call.Factory.class);
    private final Call call = mock(Call.class);
    private final ExternalApiLogger logger = mock(ExternalApiLogger.class);
    private final StoryboardJsonCodec codec = new StoryboardJsonCodec(mapper, new StoryboardResponseMapper(), new SimpleMeterRegistry());
    private final QwenStoryboardSettings settings = QwenStoryboardSettings.defaults();
    private final SimpleMeterRegistry meterRegistry = new SimpleMeterRegistry();
    private final StoryboardGenerationRequest input = new StoryboardGenerationRequest("발표 전에 노트북이 업데이트됐다.",
            "Keep the facts. Return storyboard JSON.");
    private final QwenStoryboardGenerator generator = new QwenStoryboardGenerator(
            new QwenChatClient(calls, mapper, KEY), settings, codec, logger,
            new QwenStageMetrics(meterRegistry, settings.model()));

    @Test
    @DisplayName("이미 만료된 컨텍스트는 준비 오류로 바꾸지 않고 TIMEOUT으로 기록한다")
    void preserveExpiredContextBeforeRequest() {
        var context = new StoryboardAttemptContext(0, () -> 0);

        assertThatThrownBy(() -> generator.generate(input.withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT));

        verifyNoInteractions(calls, logger);
        assertThat(meterRegistry.get("harudle.qwen.stage.calls").tag("failureType", "TIMEOUT").counter().count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("명시적 취소는 내부 오류로 바꾸지 않고 CANCELLED로 전달한다")
    void preserveExplicitCancellationBeforeRequest() {
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), () -> 0);
        context.cancel(CancellationReason.CANCELLED);

        assertThatThrownBy(() -> generator.generate(input.withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure -> {
                    assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.PROVIDER_ERROR);
                    assertThat(failure.providerFailureType()).isEqualTo(AiProviderFailureType.CANCELLED);
                });
        verifyNoInteractions(calls, logger);
    }

    @Test
    @DisplayName("HTTP 취소에 따른 I/O 오류를 원래 TIMEOUT 사유로 유지한다")
    void preserveDeadlineAfterHttpCancellation() throws Exception {
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), () -> 0);
        when(calls.newCall(any(Request.class))).thenReturn(call);
        when(call.timeout()).thenReturn(new Timeout());
        when(call.execute()).thenAnswer(invocation -> {
            context.cancel(CancellationReason.TIMEOUT);
            throw new IOException("private cause");
        });

        assertThatThrownBy(() -> generator.generate(input.withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure -> {
                    assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT);
                    assertThat(failure.providerFailureType()).isEqualTo(AiProviderFailureType.UNKNOWN);
                    assertThat(failure.getCause()).isNull();
                });
        verify(call).cancel();
        verifyNoInteractions(logger);
    }

    @Test
    @DisplayName("만료 후 JSON 검증이 실패해도 응답 처리 오류 대신 TIMEOUT으로 기록한다")
    void preserveDeadlineAfterResponseValidationFailure() throws Exception {
        AtomicLong clock = new AtomicLong();
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), clock::get);
        var failingCodec = mock(StoryboardJsonCodec.class);
        when(failingCodec.schemaJson(any())).thenReturn("{}");
        when(failingCodec.decode(any(), any())).thenAnswer(invocation -> {
            clock.set(Duration.ofSeconds(61).toNanos());
            throw new IllegalArgumentException("fixture");
        });
        when(call.timeout()).thenReturn(new Timeout());
        respond(200, completion(StoryboardTestFixtures.storyboardJson(), "stop", Map.of()));
        var validatingGenerator = new QwenStoryboardGenerator(new QwenChatClient(calls, mapper, KEY), settings,
                failingCodec, logger, new QwenStageMetrics(meterRegistry, settings.model()));

        assertThatThrownBy(() -> validatingGenerator.generate(input.withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT));
        assertThat(meterRegistry.get("harudle.qwen.stage.calls").tag("failureType", "TIMEOUT").counter().count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("기존 포트로 생성하고 이미지 생성기가 사용하는 동일한 스토리보드를 반환한다")
    void implementExistingPortAndProduceImageCompatibleStoryboard() throws Exception {
        respond(200, completion(StoryboardTestFixtures.storyboardJson(), "stop", Map.of(
                "prompt_tokens", 100, "completion_tokens", 500, "total_tokens", 600,
                "completion_tokens_details", Map.of("reasoning_tokens", 110))));
        StoryboardGenerator port = generator;

        var result = port.generate(input);

        assertThat(result.storyboard().panels()).hasSize(4);
        assertThat(result.tokenUsage().promptTokenCount()).isEqualTo(100);
        assertThat(result.tokenUsage().candidateTokenCount()).isEqualTo(390);
        assertThat(result.tokenUsage().thoughtTokenCount()).isEqualTo(110);
        assertThat(result.tokenUsage().totalTokenCount()).isEqualTo(600);
        assertThat(result.providerInfo().provider()).isEqualTo("qwen");
        assertThat(result.providerInfo().model()).isEqualTo(settings.model());
        assertThat(new DiaryImagePromptRenderer().render(result.storyboard()))
                .contains("준비 완료", "작은 화면 출동", "upper-left");
        ArgumentCaptor<Request> request = ArgumentCaptor.forClass(Request.class);
        verify(calls, times(1)).newCall(request.capture());
        verify(call, times(1)).execute();
        assertThat(request.getValue().url().toString()).isEqualTo(QwenChatClient.TOKEN_PLAN_ENDPOINT.toString());
        assertThat(request.getValue().header("Authorization")).isEqualTo("Bearer " + KEY);
        verifyNoInteractions(logger);
        assertThat(meterRegistry.get("harudle.qwen.stage.calls")
                .tags("outcome", "success", "failureType", "none").counter().count()).isEqualTo(1);
        assertThat(meterRegistry.get("harudle.qwen.tokens").tag("kind", "candidate").counter().count())
                .isEqualTo(390);
    }

    @Test
    @DisplayName("기본 Max 1024 설정과 변경 가능한 모델 설정을 같은 요청 구성기로 전달한다")
    void configureModelWithoutAddingProviderSwitches() {
        var request = new QwenStoryboardRequestFactory(settings, codec).create(input);
        var json = mapper.valueToTree(request.payload());
        assertThat(json.path("model").asString()).isEqualTo("qwen3.8-max");
        assertThat(json.path("thinking_budget").asInt()).isEqualTo(1024);
        assertThat(json.path("enable_thinking").asBoolean()).isTrue();
        assertThat(json.path("messages").path(0).path("content").asString())
                .startsWith(input.storyboardPromptText()).contains("<output_schema>", "<qwen_caption_focus>");
        assertThat(mapper.writeValueAsString(request.payload())).doesNotContain(KEY, "propertyOrdering");
        var future = new QwenStoryboardSettings("qwen-future-model", 4096, true, 2048, true,
                Duration.ofSeconds(90));
        var futureRequest = new QwenStoryboardRequestFactory(future, codec).create(input);
        assertThat(futureRequest.model()).isEqualTo("qwen-future-model");
        assertThat(futureRequest.systemPrompt()).startsWith(input.storyboardPromptText())
                .contains("<qwen_caption_focus>").doesNotContain("<output_schema>");
        assertThat(mapper.valueToTree(futureRequest.payload()).path("response_format").path("type").asString())
                .isEqualTo("json_schema");
    }

    @Test
    @DisplayName("Qwen의 색상 패널 번호가 소품 위치와 달라도 공통 매퍼가 실제 등장 패널로 계산한다")
    void deriveColorPanelNumbersFromQwenProps() throws Exception {
        respond(200, completion(StoryboardTestFixtures.storyboardJsonWithMismatchedColorPanels(),
                "stop", Map.of()));

        var storyboard = generator.generate(input).storyboard();

        assertThat(storyboard.scenePlan().focalColors().getFirst().panelNumbers()).containsExactly(1, 2, 4);
        assertThat(storyboard.scenePlan().focalColors().getLast().panelNumbers()).containsExactly(3);
        verifyNoInteractions(logger);
    }

    @Test
    @DisplayName("HTTP 상태를 기존 실패 종류로 매핑하고 재호출하거나 응답의 비밀 값을 노출하지 않는다")
    void classifyHttpFailuresWithoutRetryOrProviderBody() throws Exception {
        for (int status : new int[]{401, 429, 408, 504, 503}) {
            reset(calls, call, logger);
            respond(status, "private diary and " + KEY);
            AiGenerationErrorType expected = switch (status) {
                case 429 -> AiGenerationErrorType.RATE_LIMITED;
                case 408, 504 -> AiGenerationErrorType.TIMEOUT;
                default -> AiGenerationErrorType.PROVIDER_ERROR;
            };
            assertThatThrownBy(() -> generator.generate(input))
                    .isInstanceOfSatisfying(AiGenerationException.class, error -> {
                        assertThat(error.errorType()).isEqualTo(expected);
                        assertThat(error.getMessage()).doesNotContain(KEY, "private diary");
                        assertThat(error.getCause()).isNull();
                    });
            verify(calls, times(1)).newCall(any(Request.class));
            verify(call, times(1)).execute();
            var metadata = ArgumentCaptor.forClass(ExternalApiFailure.class);
            verify(logger).warn(metadata.capture(), any(AiGenerationException.class));
            assertThat(metadata.getValue().provider()).isEqualTo("qwen");
            assertThat(metadata.getValue().providerStatus()).isEqualTo(String.valueOf(status));
        }
    }

    @ParameterizedTest
    @CsvSource({"400,REQUEST_REJECTED", "401,AUTH_CONFIGURATION_ERROR", "403,AUTH_CONFIGURATION_ERROR",
            "404,REQUEST_REJECTED", "499,CANCELLED", "500,TRANSIENT_SERVER_ERROR", "501,UNKNOWN",
            "502,TRANSIENT_SERVER_ERROR", "503,TRANSIENT_SERVER_ERROR"})
    @DisplayName("API 제공자 오류 타입을 유지하면서 HTTP 원인 상세 유형을 구분한다")
    void normalizeHttpFailureDetailsWithoutExposingProviderResponse(int status, AiProviderFailureType expected)
            throws Exception {
        respond(status, "private diary and " + KEY);

        assertThatThrownBy(() -> generator.generate(input))
                .isInstanceOfSatisfying(AiGenerationException.class, exception -> {
                    assertThat(exception.errorType()).isEqualTo(AiGenerationErrorType.PROVIDER_ERROR);
                    assertThat(exception.providerFailureType()).isEqualTo(expected);
                    assertThat(exception.getMessage()).doesNotContain(KEY, "private diary");
                    assertThat(exception.getCause()).isNull();
                });
        verify(call, times(1)).execute();
    }

    @ParameterizedTest
    @CsvSource({"400,DataInspectionFailed", "400,data_inspection_failed",
            "200,DataInspectionFailed", "200,data_inspection_failed"})
    @DisplayName("Qwen의 명시적 콘텐츠 차단은 사용자 차단 코드와 WARN 로그로 전달한다")
    void classifyContentBlockedWithoutExposingProviderBody(int status, String code) throws Exception {
        respond(status, mapper.writeValueAsString(Map.of("error", Map.of(
                "code", code, "message", "private diary and " + KEY))));

        assertThatThrownBy(() -> generator.generate(input))
                .isInstanceOfSatisfying(AiGenerationException.class, failure -> {
                    assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.CONTENT_BLOCKED);
                    assertThat(failure.errorCode()).isEqualTo(GenerationErrorCode.AI_CONTENT_BLOCKED);
                    assertThat(failure.getMessage()).doesNotContain("private diary", KEY);
                    assertThat(failure.getCause()).isNull();
                });
        verify(call, times(1)).execute();
        var metadata = ArgumentCaptor.forClass(ExternalApiFailure.class);
        verify(logger).warn(metadata.capture(), any(AiGenerationException.class));
        assertThat(metadata.getValue().failureType()).isEqualTo("CONTENT_BLOCKED");
        assertThat(meterRegistry.get("harudle.qwen.stage.calls")
                .tag("failureType", "CONTENT_BLOCKED").counter().count()).isEqualTo(1);
    }

    @ParameterizedTest
    @CsvSource({"InvalidParameter", "InvalidParameter.DataInspection", "unknown", "''"})
    @DisplayName("콘텐츠 차단 코드가 아닌 400 오류는 기존 요청 거부 분류를 유지한다")
    void preserveOtherRequestRejections(String code) throws Exception {
        respond(400, mapper.writeValueAsString(Map.of("error", Map.of(
                "code", code, "message", "data_inspection_failed"))));

        assertFailure(AiGenerationErrorType.PROVIDER_ERROR, AiProviderFailureType.REQUEST_REJECTED);
    }

    @Test
    @DisplayName("스트리밍 중 콘텐츠 차단도 사용자 차단 코드로 전달한다")
    void classifyStreamingContentBlock() throws Exception {
        respond(200, "data: " + mapper.writeValueAsString(Map.of("error", Map.of(
                "code", "data_inspection_failed", "message", "private diary and " + KEY))) + "\n\n");

        assertThatThrownBy(() -> generator.generate(input))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.errorCode()).isEqualTo(GenerationErrorCode.AI_CONTENT_BLOCKED));
    }

    @Test
    @DisplayName("너무 큰 차단 응답은 해석하지 않고 기존 요청 거부 분류를 유지한다")
    void preserveHttpFailureForOversizedErrorBody() throws Exception {
        respond(400, mapper.writeValueAsString(Map.of("error", Map.of(
                "code", "data_inspection_failed", "message", "x".repeat(2 * 1024 * 1024)))));

        assertFailure(AiGenerationErrorType.PROVIDER_ERROR, AiProviderFailureType.REQUEST_REJECTED);
    }

    @Test
    @DisplayName("인터럽트로 중단된 Qwen 통신은 상세 취소 유형을 보존한다")
    void preserveInterruptedCancellationDetails() throws Exception {
        when(calls.newCall(any(Request.class))).thenReturn(call);
        when(call.execute()).thenThrow(new InterruptedIOException("interrupted I/O"));
        Thread.currentThread().interrupt();
        try {
            assertFailure(AiGenerationErrorType.TIMEOUT, AiProviderFailureType.CANCELLED);
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally {
            Thread.interrupted();
        }
        verify(call).cancel();
    }

    @Test
    @DisplayName("타임아웃과 네트워크 실패는 취소 후 기존 오류로 반환하며 원인 메시지를 숨긴다")
    void cancelIoFailuresWithoutLeakingCauseOrRetrying() throws Exception {
        when(calls.newCall(any(Request.class))).thenReturn(call);
        when(call.execute()).thenThrow(new InterruptedIOException(KEY));
        assertFailure(AiGenerationErrorType.TIMEOUT);
        verify(call).cancel();
        reset(call);
        when(call.execute()).thenThrow(new IOException(KEY));
        assertFailure(AiGenerationErrorType.PROVIDER_ERROR, AiProviderFailureType.NETWORK_ERROR);
        verify(call).cancel();
        verify(calls, times(2)).newCall(any(Request.class));
    }

    @Test
    @DisplayName("유효한 JSON이어도 출력 제한으로 끝났으면 잘린 출력 오류로 분류한다")
    void rejectTruncatedCompletionBeforeMapping() throws Exception {
        respond(200, completion(StoryboardTestFixtures.storyboardJson(), "length", Map.of()));
        assertFailure(AiGenerationErrorType.OUTPUT_TRUNCATED);
    }

    @Test
    @DisplayName("응답 검증이 실패해도 호출 한 번과 이미 받은 토큰 사용량은 지표에 남긴다")
    void recordReceivedUsageWhenStoryboardValidationFails() throws Exception {
        respond(200, completion("invalid storyboard", "stop", Map.of(
                "prompt_tokens", 100, "completion_tokens", 500, "total_tokens", 600,
                "completion_tokens_details", Map.of("reasoning_tokens", 110))));

        assertFailure(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR);

        assertThat(meterRegistry.get("harudle.qwen.stage.calls")
                .tags("outcome", "failure", "failureType", "RESPONSE_PROCESSING_ERROR").counter().count())
                .isEqualTo(1);
        assertThat(meterRegistry.get("harudle.qwen.tokens").tag("kind", "total").counter().count()).isEqualTo(600);
        verify(call, times(1)).execute();
    }

    @Test
    @DisplayName("응답 JSON과 공통 스키마 및 도메인 규칙 위반을 응답 처리 오류로 반환한다")
    void rejectInvalidResponseWithoutLeakingGeneratedText() throws Exception {
        List<String> bodies = List.of("not JSON " + KEY,
                StoryboardTestFixtures.storyboardJson().replace("\"panel_number\":1", "\"panel_number\":\"1\""),
                StoryboardTestFixtures.storyboardJson().replace("지금 업데이트?", "준비 완료"),
                StoryboardTestFixtures.storyboardJson().replace("작은 화면 출동", "가".repeat(25)));
        for (String body : bodies) {
            respond(200, completion(body, "stop", Map.of()));
            assertFailure(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR);
        }
    }

    @Test
    @DisplayName("추론 토큰이 보고되지 않으면 최종 본문 토큰 수를 추측하지 않는다")
    void preserveUnknownTokenCounts() {
        var usage = new QwenChatClient.Usage(100, 500, null, 600, null);
        assertThat(QwenStoryboardGenerator.tokenUsage(usage, true).candidateTokenCount()).isNull();
        assertThat(QwenStoryboardGenerator.tokenUsage(usage, true).thoughtTokenCount()).isNull();
        assertThat(QwenStoryboardGenerator.tokenUsage(usage, false).candidateTokenCount()).isEqualTo(500);
        assertThat(QwenStoryboardGenerator.tokenUsage(null, true)).isNull();
    }

    @Test
    @DisplayName("잘못된 설정과 Token Plan 이외 키는 HTTP 요청 전에 거절한다")
    void validateConfigurationBeforeSending() {
        assertThatThrownBy(() -> new QwenChatClient(calls, mapper, "sk-ordinary-key"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("sk-sp-");
        assertThatThrownBy(() -> new QwenChatClient(calls, mapper, KEY + "\n"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new QwenChatClient(calls, mapper, KEY,
                URI.create("https://user:password@example.com/chat/completions")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new QwenStoryboardSettings("", 8192, true, 1024, false, Duration.ofSeconds(1)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new QwenStoryboardSettings("qwen3.8-max", 8192, false, 1024, false,
                Duration.ofSeconds(1))).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(calls);
    }

    private void assertFailure(AiGenerationErrorType expected) {
        assertFailure(expected, AiProviderFailureType.UNKNOWN);
    }

    private void assertFailure(AiGenerationErrorType expected, AiProviderFailureType providerFailureType) {
        assertThatThrownBy(() -> generator.generate(input))
                .isInstanceOfSatisfying(AiGenerationException.class, error -> {
                    assertThat(error.errorType()).isEqualTo(expected);
                    assertThat(error.providerFailureType()).isEqualTo(providerFailureType);
                    assertThat(error.getMessage()).doesNotContain(KEY);
                    assertThat(error.getCause()).isNull();
                });
    }

    private String completion(String content, String finishReason, Map<String, Object> usage) {
        return mapper.writeValueAsString(Map.of("choices", List.of(Map.of(
                "message", Map.of("content", content), "finish_reason", finishReason)), "usage", usage));
    }

    private void respond(int code, String body) throws Exception {
        when(calls.newCall(any(Request.class))).thenReturn(call);
        when(call.execute()).thenReturn(new Response.Builder()
                .request(new Request.Builder().url(QwenChatClient.TOKEN_PLAN_ENDPOINT.toString()).build())
                .protocol(Protocol.HTTP_1_1).code(code).message("fixture")
                .body(ResponseBody.create(body, MediaType.get("application/json"))).build());
    }
}
