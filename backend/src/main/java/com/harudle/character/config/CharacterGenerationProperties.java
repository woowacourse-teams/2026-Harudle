package com.harudle.character.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 등록 캐릭터를 일기 생성에 쓰는지 여부다.
 *
 * <p>꺼져 있으면 캐릭터 API는 그대로 동작하지만 생성 접수 시 후보를 고르지 않는다.
 * 켜더라도 등록 캐릭터용 프롬프트가 있는 프롬프트 버전에서만 사용한다.
 */
@ConfigurationProperties("harudle.character.generation")
public record CharacterGenerationProperties(@DefaultValue("false") boolean enabled) {
}
