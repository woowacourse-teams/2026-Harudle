package com.harudle.common.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;

/** 추천 주제 등록 경로 하나만 전용 토큰으로 연다. 이 토큰은 다른 API에서 쓸 수 없고 회원 JWT는 여기서 쓸 수 없다. */
@Configuration(proxyBeanMethods = false)
public class DailyTopicSecurityConfiguration {

    private static final int MIN_TOKEN_LENGTH = 32;
    private static final String BEARER_PREFIX = "Bearer ";

    private final String registrationToken;

    DailyTopicSecurityConfiguration(@Value("${harudle.daily-topic.registration-token:}") String registrationToken) {
        if (!registrationToken.isBlank() && registrationToken.length() < MIN_TOKEN_LENGTH) {
            throw new IllegalStateException(
                    "DAILY_TOPIC_REGISTRATION_TOKEN은 " + MIN_TOKEN_LENGTH + "자 이상이어야 합니다.");
        }
        this.registrationToken = registrationToken;
    }

    @Bean
    @Order(-3)
    SecurityFilterChain dailyTopicSecurityFilterChain(HttpSecurity http,
            ApiAuthenticationEntryPoint authenticationEntryPoint, ApiAccessDeniedHandler accessDeniedHandler)
            throws Exception {
        http.securityMatcher(PathPatternRequestMatcher.pathPattern(
                        HttpMethod.PUT, "/api/v1/internal/daily-topics/{date}"))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                // 쿠키로 인증하지 않으므로 CSRF 토큰을 요구하지 않는다.
                .csrf(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth.anyRequest().access((authentication, context) ->
                        new AuthorizationDecision(matches(context.getRequest().getHeader(HttpHeaders.AUTHORIZATION)))))
                .exceptionHandling(exception -> exception.authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler));
        return http.build();
    }

    private boolean matches(@Nullable String authorization) {
        // 토큰을 설정하지 않은 환경에서는 어떤 요청도 허용하지 않는다.
        if (registrationToken.isBlank() || authorization == null || !authorization.startsWith(BEARER_PREFIX)) {
            return false;
        }
        // 일치하는 앞부분의 길이가 응답 시간으로 드러나지 않도록 상수 시간으로 비교한다.
        return MessageDigest.isEqual(registrationToken.getBytes(StandardCharsets.UTF_8),
                authorization.substring(BEARER_PREFIX.length()).getBytes(StandardCharsets.UTF_8));
    }
}
