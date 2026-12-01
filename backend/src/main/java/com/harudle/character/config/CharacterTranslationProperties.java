package com.harudle.character.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 캐릭터 추가 특징의 영어 변환 설정이다.
 *
 * <p>{@code provider}가 {@code none}이면 변환하지 않고 원문만 저장하며, 추가 특징은 그림에 반영되지 않는다.
 * {@code openai}는 {@code openaiApiKey}로 Chat Completions를, {@code gemini}는 기존 Gemini 클라이언트 설정을 쓴다.
 */
@ConfigurationProperties("harudle.character.translation")
public record CharacterTranslationProperties(
        @DefaultValue("none") String provider,
        String openaiApiKey,
        @DefaultValue("gpt-6-luna") String openaiModel,
        @DefaultValue("gemini-3.5-flash") String geminiModel,
        @DefaultValue("20s") Duration timeout
) {

    public CharacterTranslationProperties {
        provider = provider == null ? "none" : provider.strip().toLowerCase(java.util.Locale.ROOT);
        if (!provider.equals("none") && !provider.equals("openai") && !provider.equals("gemini")) {
            throw new IllegalArgumentException("캐릭터 추가 특징 변환 제공자는 none, openai, gemini 중 하나여야 합니다.");
        }
        if (provider.equals("openai") && (openaiApiKey == null || openaiApiKey.isBlank())) {
            throw new IllegalArgumentException("OpenAI로 캐릭터 추가 특징을 변환하려면 API 키가 필요합니다.");
        }
        if (timeout == null || timeout.isZero() || timeout.isNegative()) {
            throw new IllegalArgumentException("캐릭터 추가 특징 변환 제한 시간은 양수여야 합니다.");
        }
    }

    @Override
    public String toString() {
        return "CharacterTranslationProperties[provider=%s, openaiApiKey=***, openaiModel=%s, geminiModel=%s, timeout=%s]"
                .formatted(provider, openaiModel, geminiModel, timeout);
    }
}
