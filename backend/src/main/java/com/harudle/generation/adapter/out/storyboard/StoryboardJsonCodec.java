package com.harudle.generation.adapter.out.storyboard;

import com.harudle.generation.diary.domain.Storyboard;
import com.harudle.generation.diary.service.port.dto.StoryboardGenerationRequest;
import java.util.Objects;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class StoryboardJsonCodec {

    private final ObjectMapper objectMapper;
    private final StoryboardResponseMapper responseMapper;

    public StoryboardJsonCodec(ObjectMapper objectMapper, StoryboardResponseMapper responseMapper) {
        this.objectMapper = Objects.requireNonNull(objectMapper);
        this.responseMapper = Objects.requireNonNull(responseMapper);
    }

    /** 기존 {@code cast_continuity} 응답을 읽는다. */
    public Storyboard decode(String content) {
        JsonNode json = objectMapper.readTree(content);
        StoryboardSchemaValidator.validate(json, StoryboardResponseSchema.schema());
        return responseMapper.map(objectMapper.treeToValue(json, StoryboardResponse.class));
    }

    /** 요청이 사용한 응답 스키마로 읽고, 등장인물 구조이면 후보 스냅샷으로 등장인물을 확정한다. */
    public Storyboard decode(String content, StoryboardGenerationRequest request) {
        Objects.requireNonNull(request);
        if (request.castContext().isEmpty()) {
            return decode(content);
        }
        JsonNode json = objectMapper.readTree(content);
        StoryboardSchemaValidator.validate(json, StoryboardResponseSchema.castSchema());
        return responseMapper.map(
                objectMapper.treeToValue(json, StoryboardResponse.class),
                request.castContext().orElseThrow()
        );
    }

    public String schemaJson() {
        return objectMapper.writeValueAsString(StoryboardResponseSchema.schema());
    }

    public String schemaJson(StoryboardGenerationRequest request) {
        return objectMapper.writeValueAsString(StoryboardResponseSchema.schemaFor(request));
    }
}
