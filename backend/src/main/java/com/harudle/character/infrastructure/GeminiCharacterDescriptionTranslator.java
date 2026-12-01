package com.harudle.character.infrastructure;

import com.google.genai.Client;
import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.Part;
import com.harudle.character.domain.ExtraDescriptionTranslation;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.character.service.port.CharacterTranslationUnavailableException;
import java.util.Objects;
import tools.jackson.databind.ObjectMapper;

/** Gemini로 추가 특징을 변환한다. 응답 JSON 스키마를 지정한다. */
final class GeminiCharacterDescriptionTranslator implements CharacterDescriptionTranslator, AutoCloseable {

    private static final int MAX_OUTPUT_TOKENS = 1024;

    private final Client client;
    private final ObjectMapper mapper;
    private final String model;
    private final GenerateContentConfig config;

    GeminiCharacterDescriptionTranslator(Client client, ObjectMapper mapper, String model) {
        this.client = Objects.requireNonNull(client);
        this.mapper = Objects.requireNonNull(mapper);
        this.model = Objects.requireNonNull(model);
        this.config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(CharacterDescriptionTranslationPrompt.SYSTEM_PROMPT)))
                .responseMimeType("application/json")
                .responseJsonSchema(CharacterDescriptionTranslationPrompt.RESPONSE_SCHEMA)
                .maxOutputTokens(MAX_OUTPUT_TOKENS)
                .candidateCount(1)
                .build();
    }

    @Override
    public ExtraDescriptionTranslation translate(String sourceText, boolean pet) {
        try {
            GenerateContentResponse response = client.models.generateContent(
                    model, CharacterDescriptionTranslationPrompt.userPrompt(sourceText, pet), config);
            return CharacterDescriptionTranslationPrompt.parse(mapper, response == null ? null : response.text());
        } catch (RuntimeException exception) {
            throw new CharacterTranslationUnavailableException("Gemini 추가 특징 변환에 실패했습니다.", exception);
        }
    }

    @Override
    public void close() {
        client.close();
    }
}
