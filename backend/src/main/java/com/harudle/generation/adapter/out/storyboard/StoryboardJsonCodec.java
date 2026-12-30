package com.harudle.generation.adapter.out.storyboard;

import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.domain.StoryboardCastException;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class StoryboardJsonCodec {

    static final String CAST_REJECTION_METRIC = "harudle.storyboard.cast.rejections";
    private static final Logger LOGGER = LoggerFactory.getLogger(StoryboardJsonCodec.class);

    private final ObjectMapper objectMapper;
    private final StoryboardResponseMapper responseMapper;
    private final MeterRegistry meterRegistry;

    public StoryboardJsonCodec(
            ObjectMapper objectMapper,
            StoryboardResponseMapper responseMapper,
            MeterRegistry meterRegistry
    ) {
        this.objectMapper = Objects.requireNonNull(objectMapper);
        this.responseMapper = Objects.requireNonNull(responseMapper);
        this.meterRegistry = Objects.requireNonNull(meterRegistry);
        // 실패가 없어도 수집 대상에 보이도록 모든 원인을 0으로 등록한다.
        for (StoryboardCastException.Reason reason : StoryboardCastException.Reason.values()) {
            castRejections(reason);
        }
    }

    /** 기존 {@code cast_continuity} 응답을 읽는다. */
    public Storyboard decode(String content) {
        JsonNode json = objectMapper.readTree(content);
        StoryboardSchemaValidator.validate(json, StoryboardResponseSchema.schema());
        return responseMapper.map(objectMapper.treeToValue(json, StoryboardResponse.class));
    }

    /**
     * 요청이 사용한 응답 스키마로 읽고, 등장인물 구조이면 후보 스냅샷으로 등장인물을 확정한다.
     *
     * <p>등장인물 연결이 맞지 않으면 고정된 원인만 로그와 지표에 남기고 같은 예외를 다시 던진다.
     * 생성 실패 종류와 보조 제공자 재요청은 다른 응답 형식 오류와 같다.
     */
    public Storyboard decode(String content, StoryboardGenerationRequest request) {
        Objects.requireNonNull(request);
        if (request.castContext().isEmpty()) {
            return decode(content);
        }
        JsonNode json = objectMapper.readTree(content);
        StoryboardSchemaValidator.validate(json, StoryboardResponseSchema.castSchema());
        try {
            return responseMapper.map(
                    objectMapper.treeToValue(json, StoryboardResponse.class),
                    request.castContext().orElseThrow()
            );
        } catch (StoryboardCastException exception) {
            recordCastRejection(exception.reason());
            throw exception;
        }
    }

    public String schemaJson() {
        return objectMapper.writeValueAsString(StoryboardResponseSchema.schema());
    }

    public String schemaJson(StoryboardGenerationRequest request) {
        return objectMapper.writeValueAsString(StoryboardResponseSchema.schemaFor(request));
    }

    private void recordCastRejection(StoryboardCastException.Reason reason) {
        LOGGER.atWarn()
                .addKeyValue("event", "storyboard_cast_rejected")
                .addKeyValue("reason", reason.name())
                .log("event=storyboard_cast_rejected reason={}", reason.name());
        castRejections(reason).increment();
    }

    private Counter castRejections(StoryboardCastException.Reason reason) {
        return meterRegistry.counter(CAST_REJECTION_METRIC, "reason", reason.name());
    }
}
