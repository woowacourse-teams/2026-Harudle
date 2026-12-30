package com.harudle.generation.config;

import com.harudle.generation.prompt.domain.GenerationPrompt;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

/**
 * 비어 있는 DB에 넣는 첫 생성 프롬프트다.
 *
 * <p>등록 캐릭터용 두 프롬프트는 선택 값이며, 함께 지정했을 때만 첫 프롬프트가 등록 캐릭터를 지원한다.
 */
@ConfigurationProperties("harudle.generation.prompt-bootstrap")
public record GenerationPromptBootstrapProperties(
        boolean enabled,
        String storyboardPromptText,
        String imageStylePromptText,
        String imageAssetObjectKey,
        String castStoryboardPromptText,
        String castImageStylePromptText
) {

    @ConstructorBinding
    public GenerationPromptBootstrapProperties {
    }

    public GenerationPromptBootstrapProperties(
            boolean enabled,
            String storyboardPromptText,
            String imageStylePromptText,
            String imageAssetObjectKey
    ) {
        this(enabled, storyboardPromptText, imageStylePromptText, imageAssetObjectKey, null, null);
    }

    public GenerationPrompt createPrompt() {
        if (!enabled) {
            throw new IllegalStateException("생성 프롬프트 초기화가 활성화되지 않았습니다.");
        }

        return new GenerationPrompt(
                storyboardPromptText,
                imageStylePromptText,
                imageAssetObjectKey,
                castStoryboardPromptText,
                castImageStylePromptText
        );
    }
}
