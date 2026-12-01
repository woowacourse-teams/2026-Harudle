package com.harudle.character.infrastructure;

import com.google.genai.types.HttpOptions;
import com.google.genai.types.HttpRetryOptions;
import com.harudle.character.config.CharacterTranslationProperties;
import com.harudle.character.service.port.CharacterDescriptionTranslator;
import com.harudle.generation.adapter.out.gemini.client.GeminiClientFactory;
import com.harudle.generation.adapter.out.openai.OpenAiChatClient;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * 추가 특징 변환 제공자를 고른다.
 *
 * <p>{@code none}이면 변환하지 않는다. {@code gemini}는 생성 어댑터의 Gemini 클라이언트 설정이 켜져 있어야 한다.
 */
@Configuration(proxyBeanMethods = false)
class CharacterTranslationConfiguration {

    @Bean
    CharacterDescriptionTranslator characterDescriptionTranslator(
            CharacterTranslationProperties properties,
            ObjectMapper objectMapper,
            ObjectProvider<GeminiClientFactory> geminiClientFactory
    ) {
        return switch (properties.provider()) {
            case "openai" -> new OpenAiCharacterDescriptionTranslator(
                    new OpenAiChatClient(OpenAiChatClient.httpClient(properties.timeout()), objectMapper,
                            properties.openaiApiKey()),
                    objectMapper,
                    properties.openaiModel()
            );
            case "gemini" -> {
                GeminiClientFactory factory = geminiClientFactory.getIfAvailable();
                if (factory == null) {
                    throw new IllegalStateException("Gemini로 캐릭터 추가 특징을 변환하려면 생성 어댑터를 켜야 합니다.");
                }
                HttpOptions httpOptions = HttpOptions.builder()
                        .timeout(Math.toIntExact(properties.timeout().toMillis()))
                        .retryOptions(HttpRetryOptions.builder().attempts(1).httpStatusCodes(List.of()).build())
                        .build();
                yield new GeminiCharacterDescriptionTranslator(factory.create(httpOptions), objectMapper,
                        properties.geminiModel());
            }
            default -> CharacterDescriptionTranslator.disabled();
        };
    }
}
