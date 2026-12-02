package com.harudle.generation.experiment;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.genai.Client;
import com.google.genai.Models;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.HttpRetryOptions;
import com.harudle.common.logging.ExternalApiLogger;
import com.harudle.generation.adapter.out.gemini.DiaryImagePromptRenderer;
import com.harudle.generation.adapter.out.gemini.GeminiDiaryImageGenerator;
import com.harudle.generation.adapter.out.gemini.GeminiExceptionTranslator;
import com.harudle.generation.adapter.out.gemini.GeminiFailureReporter;
import com.harudle.generation.adapter.out.gemini.GeminiStageMetrics;
import com.harudle.generation.adapter.out.gemini.GeminiStoryboardGenerator;
import com.harudle.generation.adapter.out.gemini.client.ExpressGeminiClientFactory;
import com.harudle.generation.adapter.out.gemini.client.GeminiClientFactory;
import com.harudle.generation.adapter.out.gemini.client.GeminiStoryboardCallScope;
import com.harudle.generation.adapter.out.gemini.client.VertexGeminiClientFactory;
import com.harudle.generation.adapter.out.openai.OpenAiChatClient;
import com.harudle.generation.adapter.out.openai.OpenAiDiaryImageGenerator;
import com.harudle.generation.adapter.out.openai.OpenAiStageMetrics;
import com.harudle.generation.adapter.out.openai.OpenAiStoryboardGenerator;
import com.harudle.generation.adapter.out.openai.OpenAiStoryboardSettings;
import com.harudle.generation.adapter.out.storyboard.StoryboardJsonCodec;
import com.harudle.generation.adapter.out.storyboard.StoryboardRequestRenderer;
import com.harudle.generation.adapter.out.storyboard.StoryboardResponseMapper;
import com.harudle.generation.config.GeminiGenerationProperties;
import com.harudle.generation.config.ImageProviderProperties;
import com.harudle.generation.diary.service.port.DiaryImageGenerator;
import com.harudle.generation.diary.service.port.StoryboardGenerator;
import com.harudle.generation.diary.domain.CastMember;
import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.service.port.dto.CastCandidate;
import com.harudle.generation.diary.service.port.dto.DiaryImageGenerationRequest;
import com.harudle.generation.diary.service.port.dto.GeneratedImage;
import com.harudle.generation.diary.service.port.dto.ReferenceImage;
import com.harudle.generation.diary.service.port.dto.StoryboardCastContext;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 개인 맞춤 캐릭터 파이프라인을 실제 Gemini로 실행하는 수동 실험이다.
 *
 * <p>CI와 일반 테스트에서는 실행하지 않는다. {@code HARUDLE_CAST_EXPERIMENT=true}일 때만 실행하며 비용이 발생한다.
 * 운영 생성 경로, DB와 S3를 사용하지 않고 입력 폴더의 프롬프트 초안, 참조 이미지와 픽스처만 읽는다.
 *
 * <p>입력 폴더({@code HARUDLE_CAST_EXPERIMENT_DIR}, 기본값 {@code ../artifacts/character-profile}) 구성:
 * <ul>
 *     <li>{@code storyboard-prompt-cast-draft.txt}: 스토리보드 시스템 프롬프트</li>
 *     <li>{@code image-style-prompt-cast-draft.txt}: 이미지 화풍 프롬프트 ({@code full} 모드)</li>
 *     <li>{@code reference-style.png}: 화풍 참조 이미지 ({@code full} 모드)</li>
 *     <li>{@code fixtures/cast-profiles.json}: 등록 캐릭터 후보 목록</li>
 *     <li>{@code fixtures/diaries/*.txt}: 일기 본문</li>
 * </ul>
 *
 * <p>환경 변수:
 * <ul>
 *     <li>{@code HARUDLE_CAST_EXPERIMENT_MODE}: {@code storyboard}(기본) 또는 {@code full}</li>
 *     <li>{@code HARUDLE_CAST_EXPERIMENT_PROVIDER}: {@code gemini}(기본) 또는 {@code openai}
 *     ({@code OPENAI_API_KEY}, {@code OPENAI_STORYBOARD_MODEL}, {@code OPENAI_STORYBOARD_REASONING_EFFORT},
 *     {@code OPENAI_STORYBOARD_MAX_OUTPUT_TOKENS}, {@code OPENAI_IMAGE_MODEL}, {@code OPENAI_IMAGE_QUALITY})</li>
 *     <li>{@code HARUDLE_CAST_EXPERIMENT_REPEAT}: 일기별 반복 횟수, 기본 1</li>
 *     <li>{@code HARUDLE_CAST_EXPERIMENT_ONLY}: 쉼표로 구분한 일기 파일 이름 접두어</li>
 *     <li>{@code GEMINI_AUTH_MODE}: {@code express}(기본, Vertex Express {@code GEMINI_API_KEY}),
 *     {@code developer}(Gemini Developer API {@code GEMINI_API_KEY}) 또는
 *     {@code vertex}({@code GOOGLE_CLOUD_PROJECT}, {@code GOOGLE_CLOUD_LOCATION}, Application Default Credentials)</li>
 *     <li>{@code GEMINI_STORYBOARD_MODEL}, {@code GEMINI_IMAGE_MODEL}, {@code GEMINI_STORYBOARD_THINKING_LEVEL}</li>
 * </ul>
 *
 * <p>결과는 입력 폴더의 {@code runs/<시각>/}에 일기별 요청 본문, LLM 원문 응답, 확정 스토리보드,
 * 이미지 프롬프트와 이미지로 저장하고 {@code summary.md}에 등장인물 연결 결과를 모은다.
 */
@Tag("live-ai")
@EnabledIfEnvironmentVariable(named = "HARUDLE_CAST_EXPERIMENT", matches = "true")
class CastExperimentRunnerTest {

    private static final String PROTAGONIST_RELATION = "protagonist";
    private static final Duration STORYBOARD_TIMEOUT = Duration.ofSeconds(120);
    private static final Duration IMAGE_TIMEOUT = Duration.ofSeconds(180);

    private final JsonMapper mapper = JsonMapper.builder().build();

    @Test
    @DisplayName("등록 캐릭터 픽스처로 실제 스토리보드와 이미지를 생성해 결과를 저장한다")
    void runExperiment() throws Exception {
        Path inputDir = Path.of(env("HARUDLE_CAST_EXPERIMENT_DIR").orElse("../artifacts/character-profile"))
                .toAbsolutePath().normalize();
        boolean fullMode = "full".equalsIgnoreCase(env("HARUDLE_CAST_EXPERIMENT_MODE").orElse("storyboard"));
        int repeat = Integer.parseInt(env("HARUDLE_CAST_EXPERIMENT_REPEAT").orElse("1"));
        List<String> only = env("HARUDLE_CAST_EXPERIMENT_ONLY")
                .map(value -> List.of(value.split(",")))
                .orElse(List.of());

        String storyboardPrompt = Files.readString(inputDir.resolve("storyboard-prompt-cast-draft.txt"));
        List<CastCandidate> candidates = readCandidates(inputDir.resolve("fixtures/cast-profiles.json"));
        List<Path> diaries = listDiaries(inputDir.resolve("fixtures/diaries"), only);
        boolean openai = "openai".equalsIgnoreCase(env("HARUDLE_CAST_EXPERIMENT_PROVIDER").orElse("gemini"));
        AtomicReference<String> rawStoryboard = new AtomicReference<>();
        DiaryImagePromptRenderer promptRenderer = new DiaryImagePromptRenderer();
        StoryboardGenerator storyboardGenerator;
        DiaryImageGenerator imageGenerator = null;
        String storyboardModel;
        String imageModel;
        if (openai) {
            OpenAiStoryboardSettings settings = openAiStoryboardSettings();
            ImageProviderProperties imageProperties = openAiImageProperties();
            storyboardGenerator = openAiStoryboardGenerator(settings, rawStoryboard);
            storyboardModel = settings.model() + " (reasoning " + settings.reasoningEffort() + ")";
            imageModel = imageProperties.openaiModel() + " (quality " + imageProperties.openaiQuality() + ")";
            if (fullMode) {
                imageGenerator = new OpenAiDiaryImageGenerator(imageProperties, "1:1", promptRenderer,
                        JsonMapper.builder().build(), new SimpleMeterRegistry());
            }
        } else {
            GeminiGenerationProperties properties = generationProperties();
            GeminiClientFactory clientFactory = clientFactory();
            storyboardGenerator = storyboardGenerator(clientFactory, properties, rawStoryboard);
            storyboardModel = properties.storyboardModel() + " (thinking " + properties.storyboardThinkingLevel() + ")";
            imageModel = properties.imageModel();
            if (fullMode) {
                imageGenerator = imageGenerator(clientFactory, properties, promptRenderer);
            }
        }
        String imageStylePrompt = null;
        ReferenceImage referenceImage = null;
        if (fullMode) {
            imageStylePrompt = Files.readString(inputDir.resolve("image-style-prompt-cast-draft.txt"));
            referenceImage = new ReferenceImage(
                    new ByteArrayResource(Files.readAllBytes(inputDir.resolve("reference-style.png"))),
                    MediaType.IMAGE_PNG
            );
        }

        Path runDir = inputDir.resolve("runs")
                .resolve(LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")));
        Files.createDirectories(runDir);
        List<String> summary = new ArrayList<>(List.of(
                "# Cast experiment " + runDir.getFileName(),
                "",
                "- mode: " + (fullMode ? "full" : "storyboard"),
                "- provider: " + (openai ? "openai" : "gemini"),
                "- storyboard model: " + storyboardModel,
                "- image model: " + (fullMode ? imageModel : "-"),
                "",
                "| diary | run | candidates | cast (id → name / profile / outfit today) | result |",
                "| --- | --- | --- | --- | --- |"
        ));

        for (Path diary : diaries) {
            String diaryText = Files.readString(diary).strip();
            StoryboardCastContext castContext = new StoryboardCastContext(selectCandidates(diaryText, candidates));
            StoryboardGenerationRequest request = new StoryboardGenerationRequest(diaryText, storyboardPrompt)
                    .withCastContext(castContext);
            for (int run = 1; run <= repeat; run++) {
                String name = baseName(diary) + (repeat > 1 ? "-" + run : "");
                Path outDir = Files.createDirectories(runDir.resolve(name));
                Files.writeString(outDir.resolve("request.txt"), StoryboardRequestRenderer.render(request));
                rawStoryboard.set(null);
                String result;
                String castSummary = "-";
                try {
                    Storyboard storyboard = storyboardGenerator.generate(request).storyboard();
                    castSummary = summarizeCast(storyboard.cast());
                    Files.writeString(outDir.resolve("storyboard.json"),
                            mapper.writerWithDefaultPrettyPrinter().writeValueAsString(storyboard));
                    Files.writeString(outDir.resolve("image-prompt.txt"), promptRenderer.render(storyboard));
                    result = "storyboard ok";
                    if (fullMode) {
                        GeneratedImage image = imageGenerator.generate(
                                new DiaryImageGenerationRequest(storyboard, imageStylePrompt, referenceImage)
                        );
                        Files.write(outDir.resolve("image." + extension(image.mediaType())),
                                image.resource().getContentAsByteArray());
                        result = "image ok";
                    }
                } catch (RuntimeException exception) {
                    result = "FAILED: " + exception.getClass().getSimpleName();
                    Files.writeString(outDir.resolve("error.txt"), describe(exception));
                } finally {
                    if (rawStoryboard.get() != null) {
                        Files.writeString(outDir.resolve("storyboard-raw.json"), prettyOrRaw(rawStoryboard.get()));
                    }
                }
                summary.add("| %s | %d | %s | %s | %s |".formatted(
                        baseName(diary), run, summarizeCandidates(castContext), castSummary, result));
                System.out.printf("[cast-experiment] %s run %d: %s%n", baseName(diary), run, result);
            }
        }
        Files.write(runDir.resolve("summary.md"), summary, StandardCharsets.UTF_8);
        System.out.println("[cast-experiment] results: " + runDir);
    }

    /**
     * 실험용 후보 선정이다. 주인공은 항상 넣고, 나머지는 이름이나 별칭이 일기에 나올 때만 넣는다.
     * 운영 후보 선정 규칙은 9단계에서 정한다.
     */
    private static List<CastCandidate> selectCandidates(String diaryText, List<CastCandidate> candidates) {
        return candidates.stream()
                .filter(candidate -> PROTAGONIST_RELATION.equals(candidate.relation())
                        || diaryText.contains(candidate.name())
                        || candidate.aliases().stream().anyMatch(diaryText::contains))
                .toList();
    }

    private List<CastCandidate> readCandidates(Path file) throws IOException {
        JsonNode root = mapper.readTree(Files.readString(file));
        List<CastCandidate> candidates = new ArrayList<>();
        for (JsonNode node : root) {
            List<String> aliases = new ArrayList<>();
            node.path("aliases").forEach(alias -> aliases.add(alias.asString()));
            candidates.add(new CastCandidate(
                    node.path("ref").asString(),
                    node.path("name").asString(),
                    node.path("relation").asString(),
                    aliases,
                    node.path("appearance").asString(),
                    node.path("defaultOutfit").isMissingNode() ? null : node.path("defaultOutfit").asString(),
                    node.path("hair").isMissingNode() ? null : node.path("hair").asString()
            ));
        }
        return candidates;
    }

    private static List<Path> listDiaries(Path dir, List<String> only) throws IOException {
        try (Stream<Path> files = Files.list(dir)) {
            return files.filter(file -> file.getFileName().toString().endsWith(".txt"))
                    .filter(file -> only.isEmpty() || only.stream().anyMatch(baseName(file)::startsWith))
                    .sorted()
                    .toList();
        }
    }

    private static GeminiStoryboardGenerator storyboardGenerator(
            GeminiClientFactory clientFactory,
            GeminiGenerationProperties properties,
            AtomicReference<String> rawStoryboard
    ) {
        Client client = clientFactory.create(httpOptions(STORYBOARD_TIMEOUT));
        Models models = spy(client.models);
        doAnswer(invocation -> {
            GenerateContentResponse response = (GenerateContentResponse) invocation.callRealMethod();
            rawStoryboard.set(response == null ? null : response.text());
            return response;
        }).when(models).generateContent(anyString(), anyString(), any(GenerateContentConfig.class));
        return new GeminiStoryboardGenerator(
                models,
                properties,
                new StoryboardJsonCodec(JsonMapper.builder().build(), new StoryboardResponseMapper(), new SimpleMeterRegistry()),
                
                failureReporter(),
                new GeminiStageMetrics(new SimpleMeterRegistry()),
                new GeminiStoryboardCallScope()
        );
    }

    /** OpenAI 응답 원문은 코덱 입력에서 기록한다. 응답 처리에 실패해도 원문을 남기기 위해서다. */
    private static OpenAiStoryboardGenerator openAiStoryboardGenerator(
            OpenAiStoryboardSettings settings,
            AtomicReference<String> rawStoryboard
    ) {
        String apiKey = env("OPENAI_API_KEY")
                .orElseThrow(() -> new IllegalStateException("OPENAI_API_KEY가 필요합니다."));
        StoryboardJsonCodec codec = spy(new StoryboardJsonCodec(JsonMapper.builder().build(), new StoryboardResponseMapper(), new SimpleMeterRegistry()));
        doAnswer(invocation -> {
            rawStoryboard.set(invocation.getArgument(0));
            return invocation.callRealMethod();
        }).when(codec).decode(anyString(), any(StoryboardGenerationRequest.class));
        OpenAiChatClient client = new OpenAiChatClient(OpenAiChatClient.httpClient(settings.requestTimeout()),
                JsonMapper.builder().build(), apiKey);
        return new OpenAiStoryboardGenerator(client, settings, codec, mock(ExternalApiLogger.class),
                new OpenAiStageMetrics(new SimpleMeterRegistry(), settings.model()));
    }

    private static OpenAiStoryboardSettings openAiStoryboardSettings() {
        return new OpenAiStoryboardSettings(
                env("OPENAI_STORYBOARD_MODEL").orElse("gpt-6-luna"),
                Integer.parseInt(env("OPENAI_STORYBOARD_MAX_OUTPUT_TOKENS").orElse("8192")),
                env("OPENAI_STORYBOARD_REASONING_EFFORT").orElse("medium"),
                false,
                STORYBOARD_TIMEOUT
        );
    }

    private static ImageProviderProperties openAiImageProperties() {
        return new ImageProviderProperties(
                "openai",
                "none",
                env("OPENAI_API_KEY").orElse(null),
                env("OPENAI_IMAGE_MODEL").orElse("gpt-image-2.5-flare"),
                IMAGE_TIMEOUT,
                env("OPENAI_IMAGE_QUALITY").orElse("medium")
        );
    }

    private static GeminiDiaryImageGenerator imageGenerator(
            GeminiClientFactory clientFactory,
            GeminiGenerationProperties properties,
            DiaryImagePromptRenderer promptRenderer
    ) {
        Client client = clientFactory.create(httpOptions(IMAGE_TIMEOUT));
        return new GeminiDiaryImageGenerator(
                client.models,
                properties,
                promptRenderer,
                failureReporter(),
                new GeminiStageMetrics(new SimpleMeterRegistry())
        );
    }

    private static GeminiFailureReporter failureReporter() {
        return new GeminiFailureReporter(new GeminiExceptionTranslator(), mock(ExternalApiLogger.class));
    }

    private static HttpOptions httpOptions(Duration timeout) {
        return HttpOptions.builder()
                .timeout(Math.toIntExact(timeout.toMillis()))
                .retryOptions(HttpRetryOptions.builder().attempts(1).httpStatusCodes(List.of()).build())
                .build();
    }

    private static GeminiClientFactory clientFactory() throws IOException {
        String authMode = env("GEMINI_AUTH_MODE").orElse("express").toLowerCase(Locale.ROOT);
        if ("vertex".equals(authMode)) {
            String projectId = env("GOOGLE_CLOUD_PROJECT")
                    .orElseThrow(() -> new IllegalStateException("GOOGLE_CLOUD_PROJECT가 필요합니다."));
            return new VertexGeminiClientFactory(projectId, env("GOOGLE_CLOUD_LOCATION").orElse("global"),
                    GoogleCredentials.getApplicationDefault());
        }
        String apiKey = env("GEMINI_API_KEY").or(() -> env("GOOGLE_API_KEY"))
                .orElseThrow(() -> new IllegalStateException("GEMINI_API_KEY가 필요합니다."));
        if ("developer".equals(authMode)) {
            return (httpOptions, clientOptions) -> Client.builder()
                    .apiKey(apiKey)
                    .httpOptions(httpOptions)
                    .clientOptions(clientOptions)
                    .build();
        }
        return new ExpressGeminiClientFactory(apiKey);
    }

    private static GeminiGenerationProperties generationProperties() {
        return new GeminiGenerationProperties(
                env("GEMINI_STORYBOARD_MODEL").orElse("gemini-3.5-flash"),
                env("GEMINI_IMAGE_MODEL").orElse("gemini-3.1-flash-image"),
                env("GEMINI_STORYBOARD_THINKING_LEVEL").orElse("high"),
                "1:1",
                8192,
                1,
                IMAGE_TIMEOUT
        );
    }

    private static String summarizeCandidates(StoryboardCastContext castContext) {
        if (castContext.candidates().isEmpty()) {
            return "-";
        }
        return String.join(", ", castContext.candidates().stream()
                .map(candidate -> candidate.ref() + " " + candidate.name())
                .toList());
    }

    private static String summarizeCast(List<CastMember> cast) {
        if (cast == null || cast.isEmpty()) {
            return "(none)";
        }
        return String.join("<br>", cast.stream()
                .map(member -> "%s → %s / %s / %s".formatted(
                        member.id(),
                        member.name(),
                        member.profileRef() == null ? "-" : member.profileRef(),
                        member.outfitToday() == null ? "-" : member.outfitToday()))
                .toList());
    }

    private String prettyOrRaw(String text) {
        try {
            return mapper.writerWithDefaultPrettyPrinter().writeValueAsString(mapper.readTree(text));
        } catch (RuntimeException exception) {
            return text;
        }
    }

    private static String describe(Throwable exception) {
        StringBuilder text = new StringBuilder();
        for (Throwable current = exception; current != null; current = current.getCause()) {
            text.append(current.getClass().getName()).append(": ").append(current.getMessage()).append('\n');
        }
        return text.toString();
    }

    private static String extension(MediaType mediaType) {
        return switch (mediaType.getSubtype()) {
            case "jpeg" -> "jpg";
            case "webp" -> "webp";
            default -> "png";
        };
    }

    private static String baseName(Path file) {
        String fileName = file.getFileName().toString();
        return fileName.endsWith(".txt") ? fileName.substring(0, fileName.length() - 4) : fileName;
    }

    private static Optional<String> env(String name) {
        return Optional.ofNullable(System.getenv(name)).filter(value -> !value.isBlank());
    }
}
