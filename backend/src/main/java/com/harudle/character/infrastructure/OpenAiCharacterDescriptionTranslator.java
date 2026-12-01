package com.harudle.character.infrastructure;

import com.harudle.character.domain.ExtraDescriptionTranslation;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.character.service.port.CharacterTranslationUnavailableException;
import com.harudle.generation.adapter.out.openai.OpenAiChatClient;
import java.util.Map;
import java.util.Objects;
import tools.jackson.databind.ObjectMapper;

/** OpenAI Chat Completions로 추가 특징을 변환한다. JSON 객체 응답 모드를 쓴다. */
final class OpenAiCharacterDescriptionTranslator implements CharacterDescriptionTranslator, AutoCloseable {

    private static final int MAX_OUTPUT_TOKENS = 1024;
    private static final String REASONING_EFFORT = "low";

    private final OpenAiChatClient client;
    private final ObjectMapper mapper;
    private final String model;

    OpenAiCharacterDescriptionTranslator(OpenAiChatClient client, ObjectMapper mapper, String model) {
        this.client = Objects.requireNonNull(client);
        this.mapper = Objects.requireNonNull(mapper);
        this.model = Objects.requireNonNull(model);
    }

    @Override
    public ExtraDescriptionTranslation translate(String sourceText, boolean pet) {
        try {
            OpenAiChatClient.Completion completion = client.generate(new OpenAiChatClient.Request(
                    model,
                    CharacterDescriptionTranslationPrompt.SYSTEM_PROMPT,
                    CharacterDescriptionTranslationPrompt.userPrompt(sourceText, pet),
                    MAX_OUTPUT_TOKENS,
                    REASONING_EFFORT,
                    false,
                    Map.of()
            ));
            return CharacterDescriptionTranslationPrompt.parse(mapper, completion.content());
        } catch (RuntimeException exception) {
            throw new CharacterTranslationUnavailableException("OpenAI 추가 특징 변환에 실패했습니다.", exception);
        }
    }

    @Override
    public void close() {
        client.close();
    }
}
