package com.harudle.character.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties({CharacterGenerationProperties.class, CharacterTranslationProperties.class})
public class CharacterConfiguration {
}
