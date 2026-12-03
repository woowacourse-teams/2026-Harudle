package com.harudle.push.service;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** 좋아요와 댓글 서비스가 읽는 반응 푸시 설정을 저장소 구현과 무관하게 등록한다. */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(ReactionPushProperties.class)
class ReactionPushConfiguration {
}
