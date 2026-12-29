package com.harudle.generation.adapter.out.openai;

import com.harudle.common.logging.ExternalApiFailure;
import com.harudle.common.logging.ExternalApiLogger;
import com.harudle.generation.adapter.out.gemini.DiaryImagePromptRenderer;
import com.harudle.generation.adapter.out.http.SingleAttemptHttpTransport;
import com.harudle.generation.adapter.out.image.DiaryImagePrompt;
import com.harudle.generation.config.ImageProviderProperties;
import com.harudle.generation.diary.service.exception.AiGenerationErrorType;
import com.harudle.generation.diary.service.exception.AiGenerationException;
import com.harudle.generation.diary.service.exception.AiProviderFailureType;
import com.harudle.generation.diary.service.port.DiaryImageGenerator;
import com.harudle.generation.diary.service.port.dto.DiaryImageGenerationRequest;
import com.harudle.generation.diary.service.port.dto.GeneratedImage;
import io.micrometer.core.instrument.MeterRegistry;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import okhttp3.Call;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class OpenAiDiaryImageGenerator implements DiaryImageGenerator {

    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private static final int MAX_RESPONSE_BYTES = 28 * 1024 * 1024;
    private static final int MAX_ERROR_BYTES = 64 * 1024;
    private static final long ERROR_BODY_TIMEOUT_SECONDS = 1;
    private static final String PROVIDER = "openai";
    private static final String OPERATION = "image_generation";
    private static final String ENDPOINT = "https://api.openai.com/v1/images/edits";
    private static final byte[] PNG_SIGNATURE = {(byte) 137, 80, 78, 71, 13, 10, 26, 10};
    private final ImageProviderProperties properties;
    private final String imageSize;
    private final DiaryImagePromptRenderer renderer;
    private final ObjectMapper objectMapper;
    private final MeterRegistry metrics;
    private final Call.Factory calls;
    private final OpenAiExceptionTranslator exceptionTranslator = new OpenAiExceptionTranslator();
    private final ExternalApiLogger failureLogger = new ExternalApiLogger();
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OpenAiDiaryImageGenerator.class);

    public OpenAiDiaryImageGenerator(
            ImageProviderProperties properties, String imageAspectRatio, DiaryImagePromptRenderer renderer,
            ObjectMapper objectMapper, MeterRegistry metrics
    ) {
        this(properties, imageAspectRatio, renderer, objectMapper, metrics,
                SingleAttemptHttpTransport.builder(properties.openaiTimeout()).build());
    }

    OpenAiDiaryImageGenerator(
            ImageProviderProperties properties, String imageAspectRatio, DiaryImagePromptRenderer renderer,
            ObjectMapper objectMapper, MeterRegistry metrics, Call.Factory calls
    ) {
        if (!properties.openaiEnabled() || !properties.isOpenaiConnectionValid() || !properties.isOpenaiTimeoutValid()) {
            throw new IllegalArgumentException("유효한 OpenAI 이미지 생성 설정이 필요합니다.");
        }
        this.properties = properties;
        this.imageSize = imageSizeFor(imageAspectRatio);
        this.renderer = renderer;
        this.objectMapper = objectMapper;
        this.metrics = metrics;
        this.calls = calls;
        initializeMetrics();
    }

    @Override
    public GeneratedImage generate(DiaryImageGenerationRequest request) {
        long started = System.nanoTime();
        String outcome = "failure";
        try {
            checkInterrupted();
            GeneratedImage result = invoke(prepareRequest(request));
            checkInterrupted();
            outcome = "success";
            return result;
        } catch (AiGenerationException exception) {
            // 응답은 가상 스레드에서 읽으므로, 생성 ID가 있는 호출자 스레드에서 실패를 기록한다.
            logFailure(exception);
            throw exception;
        } finally {
            try {
                metrics.timer("harudle.image.provider.duration", "provider", "openai",
                                "model", properties.openaiModel(), "outcome", outcome)
                        .record(Duration.ofNanos(System.nanoTime() - started));
            } catch (RuntimeException exception) {
                log.warn("event=metrics_recording_failed component=openai exceptionType={}",
                        exception.getClass().getSimpleName());
            }
        }
    }

    private Request prepareRequest(DiaryImageGenerationRequest request) {
        try (var input = request.referenceImage().resource().getInputStream()) {
            byte[] reference = input.readNBytes(MAX_BYTES + 1);
            if (reference.length == 0 || reference.length > MAX_BYTES) {
                throw new IllegalArgumentException("참조 이미지 크기가 유효하지 않습니다.");
            }
            String prompt = request.imageStylePromptText() + "\n\n"
                    + DiaryImagePrompt.REFERENCE_INSTRUCTION.replace("the system instruction", "the style instructions above")
                    + "\n\n" + DiaryImagePrompt.finalTask(request, renderer);
            if (prompt.codePointCount(0, prompt.length()) > 32000) {
                throw new IllegalArgumentException("OpenAI 이미지 지시문은 32000자 이하여야 합니다.");
            }
            String mediaType = request.referenceImage().mediaType().toString();
            if (!List.of("image/png", "image/jpeg", "image/webp").contains(mediaType)) {
                throw new IllegalArgumentException("OpenAI 참조 이미지는 PNG, JPEG, WebP만 지원합니다.");
            }
            byte[] body = objectMapper.writeValueAsBytes(Map.of(
                    "model", properties.openaiModel(),
                    "prompt", prompt,
                    "images", List.of(Map.of("image_url", "data:" + mediaType + ";base64,"
                            + Base64.getEncoder().encodeToString(reference))),
                    "n", 1,
                    "size", imageSize,
                    "quality", properties.openaiQuality(),
                    "output_format", "png"
            ));
            if (body.length > MAX_BYTES) {
                throw new IllegalArgumentException("OpenAI 이미지 요청은 20MiB 이하여야 합니다.");
            }
            return new Request.Builder()
                    .url(ENDPOINT)
                    .header("Authorization", "Bearer " + properties.openaiApiKey())
                    .post(RequestBody.create(body, okhttp3.MediaType.get("application/json; charset=utf-8"))).build();
        } catch (IOException | RuntimeException exception) {
            throw exceptionTranslator.preparationFailure(exception);
        }
    }

    private Call newCall(Request request) {
        try {
            return calls.newCall(request);
        } catch (RuntimeException exception) {
            throw exceptionTranslator.providerFailure(exception);
        }
    }

    private Response callProvider(Call call) {
        try {
            return call.execute();
        } catch (IOException | RuntimeException exception) {
            throw exceptionTranslator.providerFailure(exception);
        }
    }

    private GeneratedImage invoke(Request request) {
        Call call = newCall(request);
        FutureTask<GeneratedImage> task = new FutureTask<>(() -> readResponse(call));
        try {
            checkInterrupted();
            // Socket reads need explicit Call cancellation when the waiting caller is interrupted.
            Thread.startVirtualThread(task);
            return task.get();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw exceptionTranslator.providerFailure(exception);
        } catch (ExecutionException exception) {
            checkInterrupted();
            if (exception.getCause() instanceof Error error) {
                throw error;
            }
            throw exceptionTranslator.providerFailure(exception.getCause());
        } finally {
            if (Thread.currentThread().isInterrupted()) {
                call.cancel();
                task.cancel(true);
            }
        }
    }

    private void checkInterrupted() {
        if (Thread.currentThread().isInterrupted()) {
            throw exceptionTranslator.providerFailure(new CancellationException());
        }
    }

    private GeneratedImage readResponse(Call call) {
        try (Response response = callProvider(call)) {
            if (response.code() != 200) {
                throw exceptionTranslator.httpFailure(httpError(response));
            }
            if (response.body() == null || response.body().contentType() == null
                    || !"application/json".equals(response.body().contentType().type() + "/"
                            + response.body().contentType().subtype())) {
                throw rejectResponse(OpenAiResponseFailureReason.INVALID_CONTENT_TYPE);
            }
            byte[] json = response.body().byteStream().readNBytes(MAX_RESPONSE_BYTES + 1);
            if (json.length > MAX_RESPONSE_BYTES) {
                throw rejectResponse(OpenAiResponseFailureReason.RESPONSE_TOO_LARGE);
            }
            JsonNode data;
            try {
                data = objectMapper.readTree(json);
            } catch (RuntimeException exception) {
                throw rejectResponse(OpenAiResponseFailureReason.INVALID_JSON);
            }
            var encoded = data.path("data").path(0).path("b64_json");
            if (!encoded.isString() || encoded.asString().isBlank()) {
                throw rejectResponse(OpenAiResponseFailureReason.IMAGE_MISSING);
            }
            byte[] image;
            try {
                image = Base64.getDecoder().decode(encoded.asString());
            } catch (IllegalArgumentException exception) {
                throw rejectResponse(OpenAiResponseFailureReason.INVALID_BASE64);
            }
            if (!isPng(image)) {
                throw rejectResponse(OpenAiResponseFailureReason.INVALID_PNG);
            }
            return new GeneratedImage(new ByteArrayResource(image), MediaType.IMAGE_PNG);
        } catch (IOException exception) {
            throw exceptionTranslator.providerFailure(exception);
        } catch (AiGenerationException exception) {
            throw exception;
        } catch (RuntimeException exception) {
            throw rejectResponse(OpenAiResponseFailureReason.UNEXPECTED_RESPONSE_ERROR);
        }
    }

    private OpenAiImageHttpException httpError(Response response) {
        return new OpenAiImageHttpException(response.code(), errorCode(response), response.header("x-request-id"));
    }

    /** 오류 메시지에는 요청 내용이 섞일 수 있어 고정된 코드만 읽는다. 읽지 못해도 HTTP 상태 분류는 유지한다. */
    private String errorCode(Response response) {
        if (response.body() == null) {
            return null;
        }
        try {
            // 이미 확인된 실패의 반환이 진단용 본문 때문에 늦어지지 않도록 읽는 시간을 따로 제한한다.
            response.body().source().timeout().deadline(ERROR_BODY_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            byte[] json = response.body().byteStream().readNBytes(MAX_ERROR_BYTES + 1);
            if (json.length == 0 || json.length > MAX_ERROR_BYTES) {
                return null;
            }
            JsonNode error = objectMapper.readTree(json).path("error");
            String code = error.path("code").asString("");
            return code.isBlank() ? error.path("type").asString("") : code;
        } catch (IOException | RuntimeException exception) {
            return null;
        }
    }

    private void logFailure(AiGenerationException failure) {
        String status = null;
        String code = null;
        String requestId = null;
        if (failure.getCause() instanceof OpenAiImageHttpException http) {
            status = Integer.toString(http.statusCode());
            code = http.errorCode();
            requestId = http.requestId();
        }
        ExternalApiFailure metadata =
                new ExternalApiFailure(PROVIDER, OPERATION, failureType(failure), status, code, requestId);
        if (failure.errorType() == AiGenerationErrorType.RESPONSE_PROCESSING_ERROR
                || failure.errorType() == AiGenerationErrorType.INTERNAL_ERROR) {
            failureLogger.error(metadata, failure);
        } else {
            failureLogger.warn(metadata, failure);
        }
    }

    private static String failureType(AiGenerationException failure) {
        if (failure.errorType() == AiGenerationErrorType.RESPONSE_PROCESSING_ERROR && failure.getCause() != null) {
            // 응답 처리 실패의 원인 메시지는 OpenAiResponseFailureReason의 고정된 이름이다.
            return failure.getCause().getMessage();
        }
        return failure.providerFailureType() == AiProviderFailureType.UNKNOWN
                ? failure.errorType().name() : failure.providerFailureType().name();
    }

    private void initializeMetrics() {
        try {
            for (String outcome : List.of("success", "failure")) {
                metrics.timer("harudle.image.provider.duration", "provider", "openai",
                        "model", properties.openaiModel(), "outcome", outcome);
            }
            for (OpenAiResponseFailureReason reason : OpenAiResponseFailureReason.values()) {
                metrics.counter("harudle.image.response.failures", "provider", "openai", "reason", reason.name());
            }
        } catch (RuntimeException exception) {
            log.warn("event=metrics_recording_failed component=openai exceptionType={}",
                    exception.getClass().getSimpleName());
        }
    }

    private AiGenerationException rejectResponse(OpenAiResponseFailureReason reason) {
        log.atWarn().addKeyValue("event", "openai_image_response_rejected")
                .addKeyValue("provider", "openai").addKeyValue("model", properties.openaiModel())
                .addKeyValue("reason", reason.name())
                .log("event=openai_image_response_rejected provider=openai model={} reason={}",
                        properties.openaiModel(), reason.name());
        try {
            metrics.counter("harudle.image.response.failures", "provider", "openai", "reason", reason.name())
                    .increment();
        } catch (RuntimeException exception) {
            log.warn("event=metrics_recording_failed component=openai exceptionType={}",
                    exception.getClass().getSimpleName());
        }
        return exceptionTranslator.responseFailure(reason);
    }

    private static String imageSizeFor(String aspectRatio) {
        // Preserve Gemini's aspect ratio; both dimensions must be multiples of 16 for Flare.
        return switch (aspectRatio) {
            case "1:1" -> "1024x1024";
            case "3:2" -> "1536x1024";
            case "2:3" -> "1024x1536";
            case "3:4" -> "960x1280";
            case "4:3" -> "1280x960";
            case "4:5" -> "1024x1280";
            case "5:4" -> "1280x1024";
            case "9:16" -> "864x1536";
            case "16:9" -> "1536x864";
            case "21:9" -> "1792x768";
            default -> throw new IllegalArgumentException("지원하지 않는 이미지 비율입니다: " + aspectRatio);
        };
    }

    private static boolean isPng(byte[] image) {
        if (image.length < 33 || image.length > MAX_BYTES
                || !Arrays.equals(Arrays.copyOf(image, 8), PNG_SIGNATURE)) {
            return false;
        }
        int width = ByteBuffer.wrap(image, 16, 4).getInt();
        int height = ByteBuffer.wrap(image, 20, 4).getInt();
        if (width <= 0 || height <= 0 || width > 4096 || height > 4096
                || (long) width * height > 4_194_304) {
            return false;
        }
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(image))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                return false;
            }
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                return reader.read(0) != null;
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException exception) {
            return false;
        }
    }
}
