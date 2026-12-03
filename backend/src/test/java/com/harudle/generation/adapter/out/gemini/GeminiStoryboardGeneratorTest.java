package com.harudle.generation.adapter.out.gemini;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.google.genai.Models;
import com.google.genai.errors.ClientException;
import com.google.genai.errors.GenAiIOException;
import com.google.genai.types.Candidate;
import com.google.genai.types.Content;
import com.google.genai.types.FinishReason;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.GenerateContentResponsePromptFeedback;
import com.google.genai.types.GenerateContentResponseUsageMetadata;
import com.google.genai.types.Part;
import com.google.genai.types.ThinkingLevel;
import com.harudle.common.logging.ExternalApiFailure;
import com.harudle.common.logging.ExternalApiLogger;
import com.harudle.common.logging.ExternalApiResponseDiagnostics;
import com.harudle.generation.adapter.out.gemini.client.GeminiStoryboardCallScope;
import com.harudle.generation.adapter.out.storyboard.StoryboardJsonCodec;
import com.harudle.generation.adapter.out.storyboard.StoryboardResponseMapper;
import com.harudle.generation.adapter.out.storyboard.StoryboardTestFixtures;
import com.harudle.generation.config.GeminiGenerationProperties;
import com.harudle.generation.diary.domain.GenerationTokenUsage;
import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.service.exception.AiGenerationErrorType;
import com.harudle.generation.diary.service.exception.AiGenerationException;
import com.harudle.generation.diary.service.exception.AiProviderFailureType;
import com.harudle.generation.diary.service.port.StoryboardAttemptContext.CancellationReason;
import com.harudle.generation.diary.service.port.StoryboardAttemptContext;
import com.harudle.generation.diary.service.port.dto.GeneratedStoryboard;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.core.exc.UnexpectedEndOfInputException;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

class GeminiStoryboardGeneratorTest {

    private final Models models = mock(Models.class);
    private final GenerateContentResponse response = mock(GenerateContentResponse.class);
    private final ExternalApiLogger externalApiLogger = mock(ExternalApiLogger.class);
    private final SimpleMeterRegistry meterRegistry = new SimpleMeterRegistry();
    private final GeminiGenerationProperties properties = createProperties();
    private final GeminiStoryboardGenerator generator = new GeminiStoryboardGenerator(
            models,
            properties,
            new StoryboardJsonCodec(JsonMapper.builder().build(), new StoryboardResponseMapper(), new SimpleMeterRegistry()),
            
            new GeminiFailureReporter(
                    new GeminiExceptionTranslator(),
                    externalApiLogger
            ),
            new GeminiStageMetrics(meterRegistry),
            new GeminiStoryboardCallScope()
    );

    @BeforeEach
    void setUp() {
        when(models.generateContent(anyString(), anyString(), any(GenerateContentConfig.class)))
                .thenReturn(response);
    }

    @Test
    @DisplayName("요청별 남은 시간을 1ms 이상 올림하고 SDK 재시도 대상과 횟수를 제한한다")
    void applyRemainingTimeoutAndDisableRequestRetries() {
        AtomicLong clock = new AtomicLong();
        var context = new StoryboardAttemptContext(1_200_001, clock::get);
        when(response.text()).thenReturn(validResponseJson());

        generator.generate(createRequest().withAttemptContext(context));

        ArgumentCaptor<GenerateContentConfig> config = ArgumentCaptor.forClass(GenerateContentConfig.class);
        verify(models).generateContent(anyString(), anyString(), config.capture());
        var http = config.getValue().httpOptions().orElseThrow();
        assertThat(http.timeout()).contains(2);
        assertThat(http.retryOptions().orElseThrow().attempts()).contains(1);
        assertThat(http.retryOptions().orElseThrow().httpStatusCodes()).contains(List.of());
    }

    @Test
    @DisplayName("이미 만료된 요청은 SDK를 호출하지 않고 준비 오류 대신 TIMEOUT으로 기록한다")
    void rejectExpiredRequestBeforePreparation() {
        var context = new StoryboardAttemptContext(0, () -> 0);

        assertThatThrownBy(() -> generator.generate(createRequest().withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT));

        verifyNoInteractions(models, externalApiLogger);
        assertThat(meterRegistry.get("harudle.gemini.stage.calls").tag("failureType", "TIMEOUT").counter().count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("명시적 취소는 SDK를 호출하지 않고 CANCELLED로 기록한다")
    void rejectExplicitlyCancelledRequest() {
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), () -> 0);
        context.cancel(CancellationReason.CANCELLED);

        assertThatThrownBy(() -> generator.generate(createRequest().withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.providerFailureType()).isEqualTo(AiProviderFailureType.CANCELLED));

        verifyNoInteractions(models, externalApiLogger);
        assertThat(meterRegistry.get("harudle.gemini.stage.calls").tag("failureType", "CANCELLED").counter().count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("HTTP 취소로 발생한 SDK I/O 오류를 원래 TIMEOUT 사유로 전달한다")
    void preserveDeadlineReasonAfterSdkCancellation() {
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), () -> 0);
        when(models.generateContent(anyString(), anyString(), any(GenerateContentConfig.class))).thenAnswer(call -> {
            context.cancel(CancellationReason.TIMEOUT);
            throw new GenAiIOException("fixture", new IOException("Canceled"));
        });

        assertThatThrownBy(() -> generator.generate(createRequest().withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure -> {
                    assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT);
                    assertThat(failure.providerFailureType()).isEqualTo(AiProviderFailureType.UNKNOWN);
                });
        verifyNoInteractions(externalApiLogger);
    }

    @Test
    @DisplayName("만료 후 응답 파싱도 실패하면 응답 처리 오류 대신 TIMEOUT으로 전달한다")
    void preserveDeadlineDuringResponseProcessing() {
        AtomicLong clock = new AtomicLong();
        var context = new StoryboardAttemptContext(Duration.ofSeconds(60).toNanos(), clock::get);
        when(response.text()).thenAnswer(call -> {
            clock.set(Duration.ofSeconds(61).toNanos());
            return "invalid JSON";
        });

        assertThatThrownBy(() -> generator.generate(createRequest().withAttemptContext(context)))
                .isInstanceOfSatisfying(AiGenerationException.class, failure ->
                        assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT));
        assertThat(meterRegistry.get("harudle.gemini.stage.calls").tag("failureType", "TIMEOUT").counter().count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("일기와 프롬프트로 Gemini 스토리보드를 생성한다")
    void generateStoryboard() {
        when(response.text()).thenReturn(validResponseJson());
        StoryboardGenerationRequest request = new StoryboardGenerationRequest(
                "오늘 친구와 카페에 갔다.",
                "스토리보드 생성 규칙"
        );

        Storyboard storyboard = generator.generate(request).storyboard();

        assertThat(storyboard.title()).isEqualTo("카페에서 생긴 일");
        assertThat(storyboard.panels()).hasSize(4);

        ArgumentCaptor<String> requestTextCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<GenerateContentConfig> configCaptor = ArgumentCaptor.forClass(GenerateContentConfig.class);
        verify(models).generateContent(
                eq("gemini-3.5-flash-lite"),
                requestTextCaptor.capture(),
                configCaptor.capture()
        );

        assertThat(requestTextCaptor.getValue()).isEqualTo("""
                <context>
                <diary>
                오늘 친구와 카페에 갔다.
                </diary>
                </context>

                <task>
                Based only on the diary above, create exactly one schema-compliant four-panel storyboard.
                Before returning, verify:
                - exactly four panels use setup → action → escalation → resolution in order
                - one source-faithful central cause-and-effect chain preserves the actual outcome
                - panel 3 contains the main turn and panel 4 completes or changes earlier meaning
                - the four captions form one connected verbal routine rather than four event labels
                - every valid character annotation is preserved consistently
                Return only the JSON.
                </task>""");

        GenerateContentConfig config = configCaptor.getValue();
        assertThat(config.systemInstruction())
                .contains(Content.fromParts(Part.fromText("스토리보드 생성 규칙")));
        assertThat(config.responseMimeType()).contains("application/json");
        assertThat(config.responseJsonSchema())
                .contains(GeminiStoryboardResponseSchema.schema());
        assertThat(config.maxOutputTokens()).contains(4096);
        assertThat(config.candidateCount()).contains(1);
        assertThat(config.thinkingConfig()).get()
                .extracting(thinkingConfig -> thinkingConfig.thinkingLevel().orElseThrow().knownEnum())
                .isEqualTo(ThinkingLevel.Known.HIGH);
        verifyNoInteractions(externalApiLogger);
        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "success", "failureType", "none")
                .counter().count()).isEqualTo(1);
    }

    @Test
    @DisplayName("성공한 스토리보드와 Gemini 토큰 사용량을 함께 반환한다")
    void returnTokenUsage() {
        when(response.text()).thenReturn(validResponseJson());
        GenerateContentResponseUsageMetadata usage = mock(GenerateContentResponseUsageMetadata.class);
        when(usage.promptTokenCount()).thenReturn(Optional.of(120));
        when(usage.candidatesTokenCount()).thenReturn(Optional.of(350));
        when(usage.thoughtsTokenCount()).thenReturn(Optional.of(80));
        when(usage.totalTokenCount()).thenReturn(Optional.of(550));
        when(response.usageMetadata()).thenReturn(Optional.of(usage));

        GeneratedStoryboard result = generator.generate(createRequest());

        assertThat(result.tokenUsage()).isEqualTo(new GenerationTokenUsage(120, 350, 80, 550));
        assertThat(result.providerInfo().provider()).isEqualTo("gemini");
        assertThat(result.providerInfo().model()).isEqualTo(properties.storyboardModel());
        assertThat(result.storyboard().panels()).hasSize(4);
        assertThat(meterRegistry.get("harudle.gemini.tokens")
                .tags("stage", "storyboard_generation", "kind", "thought")
                .counter().count()).isEqualTo(80);
    }

    @Test
    @DisplayName("Gemini의 색상 패널 번호가 소품 위치와 달라도 공통 매퍼가 실제 등장 패널로 계산한다")
    void deriveColorPanelNumbersFromGeminiProps() {
        when(response.text()).thenReturn(StoryboardTestFixtures.storyboardJsonWithMismatchedColorPanels());

        var storyboard = generator.generate(createRequest()).storyboard();

        assertThat(storyboard.scenePlan().focalColors().getFirst().panelNumbers()).containsExactly(1, 2, 4);
        assertThat(storyboard.scenePlan().focalColors().getLast().panelNumbers()).containsExactly(3);
        verifyNoInteractions(externalApiLogger);
    }

    @Test
    @DisplayName("Gemini 응답 본문이 비어 있으면 응답 처리 오류가 발생한다")
    void rejectEmptyResponse() {
        when(response.text()).thenReturn(" ");

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class, exception -> {
                    assertThat(exception.errorType()).isEqualTo(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR);
                    assertThat(exception.getCause()).isInstanceOf(IllegalStateException.class);
                });
        verify(externalApiLogger).error(
                eq(new ExternalApiFailure(
                        "gemini",
                        "storyboard_generation",
                        "EMPTY_RESPONSE",
                        null,
                        null,
                        null
                )),
                any(IllegalStateException.class),
                eq(new ExternalApiResponseDiagnostics(null, null, null, 4096, 1))
        );
    }

    @Test
    @DisplayName("출력 토큰 한도로 잘린 JSON은 종료 사유와 사용량을 남긴다")
    void reportTruncatedResponseWithDiagnostics() {
        String truncatedJson = "{\"title\":\"unfinished\"";
        when(response.text()).thenReturn(truncatedJson);
        stubFinishReason(FinishReason.Known.MAX_TOKENS);
        GenerateContentResponseUsageMetadata usage = mock(GenerateContentResponseUsageMetadata.class);
        when(usage.candidatesTokenCount()).thenReturn(Optional.of(3000));
        when(usage.thoughtsTokenCount()).thenReturn(Optional.of(900));
        when(response.usageMetadata()).thenReturn(Optional.of(usage));

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class, exception -> {
                    assertThat(exception.errorType()).isEqualTo(AiGenerationErrorType.OUTPUT_TRUNCATED);
                    assertThat(exception.getCause()).isInstanceOf(UnexpectedEndOfInputException.class);
                });
        verify(externalApiLogger).error(
                eq(new ExternalApiFailure(
                        "gemini", "storyboard_generation", "OUTPUT_TOKEN_LIMIT", null, null, null
                )),
                any(UnexpectedEndOfInputException.class),
                eq(new ExternalApiResponseDiagnostics(
                        "MAX_TOKENS", 3000, 900, 4096, truncatedJson.length()
                ))
        );
        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "failure",
                        "failureType", "OUTPUT_TOKEN_LIMIT")
                .counter().count()).isEqualTo(1);
        assertThat(meterRegistry.get("harudle.gemini.tokens")
                .tags("stage", "storyboard_generation", "kind", "thought")
                .counter().count()).isEqualTo(900);
    }

    @Test
    @DisplayName("Gemini 응답 JSON이 올바르지 않으면 응답 처리 오류가 발생한다")
    void rejectInvalidResponseJson() {
        when(response.text()).thenReturn("{invalid-json}");
        stubFinishReason(FinishReason.Known.STOP);

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(
                        AiGenerationException.class,
                        exception -> assertThat(exception.errorType())
                                .isEqualTo(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR)
                );
        verify(externalApiLogger).error(
                eq(new ExternalApiFailure(
                        "gemini", "storyboard_generation", "INVALID_JSON", null, null, null
                )),
                any(Exception.class),
                eq(new ExternalApiResponseDiagnostics("STOP", null, null, 4096, 14))
        );
    }

    @ParameterizedTest
    @ValueSource(strings = {"SAFETY", "IMAGE_SAFETY", "RECITATION", "PROHIBITED_CONTENT", "SPII"})
    @DisplayName("명시적인 생성 차단은 JSON을 읽기 전에 분류하고 경고와 지표에 남긴다")
    void rejectBlockedStoryboard(String reason) {
        when(response.candidates()).thenReturn(Optional.of(List.of(
                Candidate.builder().finishReason(new FinishReason(reason)).build())));

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class,
                        failure -> assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.CONTENT_BLOCKED));

        verify(response, never()).text();
        verify(externalApiLogger).warn(eq(new ExternalApiFailure(
                "gemini", "storyboard_generation", "CONTENT_BLOCKED", null, null, null)),
                any(IllegalStateException.class), any(ExternalApiResponseDiagnostics.class));
        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "failure", "failureType", "CONTENT_BLOCKED")
                .counter().count()).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"SAFETY", "OTHER", "JAILBREAK"})
    @DisplayName("후보 없이 프롬프트가 차단된 응답도 생성 차단으로 분류한다")
    void rejectBlockedStoryboardPrompt(String reason) {
        when(response.promptFeedback()).thenReturn(Optional.of(
                GenerateContentResponsePromptFeedback.fromJson("{\"blockReason\":\"" + reason + "\"}")));

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class,
                        failure -> assertThat(failure.errorType()).isEqualTo(AiGenerationErrorType.CONTENT_BLOCKED));
        verify(response, never()).text();
    }

    @ParameterizedTest
    @ValueSource(strings = {"OTHER", "FINISH_REASON_UNSPECIFIED", "FUTURE_REASON"})
    @DisplayName("빈 스토리보드와 알 수 없는 종료 사유만으로 콘텐츠 차단을 판단하지 않는다")
    void preserveUnknownResponseFailure(String reason) {
        when(response.candidates()).thenReturn(Optional.of(List.of(
                Candidate.builder().finishReason(new FinishReason(reason)).build())));
        when(response.text()).thenReturn("");

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class,
                        failure -> assertThat(failure.errorType())
                                .isEqualTo(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR));
    }

    @Test
    @DisplayName("Gemini 응답이 스토리보드 규칙을 위반하면 응답 처리 오류가 발생한다")
    void rejectInvalidStoryboardResponse() {
        when(response.text()).thenReturn(validResponseJson().replace(
                "\"story_role\": \"action\"",
                "\"story_role\": \"resolution\""
        ));

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class, exception -> {
                    assertThat(exception.errorType()).isEqualTo(AiGenerationErrorType.RESPONSE_PROCESSING_ERROR);
                    assertThat(exception.getCause()).isInstanceOf(IllegalArgumentException.class);
                });
    }

    @Test
    @DisplayName("Gemini 요청 시간이 초과되면 시간 초과 오류가 발생한다")
    void translateTimeoutException() {
        ClientException cause = new ClientException(408, "REQUEST_TIMEOUT", "timeout");
        when(models.generateContent(anyString(), anyString(), any(GenerateContentConfig.class)))
                .thenThrow(cause);

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOfSatisfying(AiGenerationException.class, exception -> {
                    assertThat(exception.errorType()).isEqualTo(AiGenerationErrorType.TIMEOUT);
                    assertThat(exception).hasCause(cause);
                });
        verify(externalApiLogger).warn(
                new ExternalApiFailure(
                        "gemini",
                        "storyboard_generation",
                        "TIMEOUT",
                        "REQUEST_TIMEOUT",
                        "408",
                        null
                ),
                cause
        );
    }

    @Test
    @DisplayName("429 요청 제한은 별도 실패 유형으로 집계한다")
    void classifyRateLimit() {
        ClientException cause = new ClientException(429, "RESOURCE_EXHAUSTED", "quota exceeded");
        when(models.generateContent(anyString(), anyString(), any(GenerateContentConfig.class)))
                .thenThrow(cause);

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOf(AiGenerationException.class);

        verify(externalApiLogger).warn(
                new ExternalApiFailure("gemini", "storyboard_generation", "RATE_LIMIT",
                        "RESOURCE_EXHAUSTED", "429", null),
                cause
        );
        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "failure",
                        "failureType", "RATE_LIMIT")
                .counter().count()).isEqualTo(1);
    }

    @Test
    @DisplayName("503 공급자 장애는 429와 분리한다")
    void classifyProviderUnavailable() {
        ClientException cause = new ClientException(503, "UNAVAILABLE", "provider unavailable");
        when(models.generateContent(anyString(), anyString(), any(GenerateContentConfig.class)))
                .thenThrow(cause);

        assertThatThrownBy(() -> generator.generate(createRequest()))
                .isInstanceOf(AiGenerationException.class);

        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "failure",
                        "failureType", "PROVIDER_5XX")
                .counter().count()).isEqualTo(1);
    }

    @Test
    @DisplayName("MAX_TOKENS여도 스키마에 맞는 응답은 성공으로 기록하고 종료 사유를 남긴다")
    void validResponseAtOutputLimitIsNotCountedAsFailure() {
        when(response.text()).thenReturn(validResponseJson());
        stubFinishReason(FinishReason.Known.MAX_TOKENS);

        generator.generate(createRequest());

        assertThat(meterRegistry.get("harudle.gemini.stage.calls")
                .tags("stage", "storyboard_generation", "outcome", "success", "failureType", "none")
                .counter().count()).isEqualTo(1);
        assertThat(meterRegistry.get("harudle.gemini.finish.reason")
                .tags("stage", "storyboard_generation", "reason", "MAX_TOKENS")
                .counter().count()).isEqualTo(1);
    }

    private StoryboardGenerationRequest createRequest() {
        return new StoryboardGenerationRequest("오늘 친구와 카페에 갔다.", "스토리보드 생성 규칙");
    }

    private void stubFinishReason(FinishReason.Known reason) {
        Candidate candidate = mock(Candidate.class);
        when(candidate.finishReason()).thenReturn(Optional.of(new FinishReason(reason)));
        when(response.candidates()).thenReturn(Optional.of(List.of(candidate)));
    }

    private static GeminiGenerationProperties createProperties() {
        return new GeminiGenerationProperties(
                "gemini-3.5-flash-lite",
                "gemini-3.1-flash-image",
                "high",
                "1:1",
                4096,
                3,
                Duration.ofSeconds(180)
        );
    }

    private static String validResponseJson() {
        return """
                {
                  "title": "카페에서 생긴 일",
                  "cast_continuity": "One recurring protagonist in casual clothes.",
                  "panels": [
                    {
                      "panel_number": 1,
                      "story_role": "setup",
                      "caption": "카페에 도착",
                      "scene": "A person enters a cafe.",
                      "characters": "The protagonist stands by the entrance.",
                      "emotion": "Visible excitement.",
                      "props": ["door"]
                    },
                    {
                      "panel_number": 2,
                      "story_role": "action",
                      "caption": "메뉴를 고르고",
                      "scene": "The person studies the menu.",
                      "characters": "The protagonist sits at a table.",
                      "emotion": "Focused anticipation.",
                      "props": ["menu"]
                    },
                    {
                      "panel_number": 3,
                      "story_role": "escalation",
                      "caption": "친구가 웃더니",
                      "scene": "A friend points at the drink.",
                      "characters": "Two friends sit together.",
                      "emotion": "Visible amusement.",
                      "props": ["cup"]
                    },
                    {
                      "panel_number": 4,
                      "story_role": "resolution",
                      "caption": "나도 웃었다",
                      "scene": "Both friends laugh together.",
                      "characters": "The friends lean toward each other.",
                      "emotion": "Shared laughter.",
                      "props": []
                    }
                  ],
                  "visual_plan": {
                    "environment_rule": "Keep the same cafe setting throughout.",
                    "focal_colors": [{
                      "prop": "menu",
                      "component": "cover",
                      "color_hex": "#A99BE8",
                      "panel_numbers": [2]
                    }]
                  }
                }
                """;
    }
}
