package com.harudle.dailytopic.presentation;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.common.error.ApiExceptionLoggerTestConfiguration;
import com.harudle.common.error.ProblemDetailFactory;
import com.harudle.common.error.TraceIdConfiguration;
import com.harudle.common.security.CsrfConfiguration;
import com.harudle.common.security.DailyTopicSecurityConfiguration;
import com.harudle.common.security.SecurityConfig;
import com.harudle.dailytopic.service.DailyTopicRegistrationService;
import com.harudle.dailytopic.service.exception.DailyTopicAlreadyRegisteredException;
import com.harudle.dailytopic.service.exception.DailyTopicRegistrationClosedException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@WebMvcTest(value = DailyTopicController.class,
        properties = "harudle.daily-topic.registration-token=" + DailyTopicControllerTest.TOKEN)
@Import({ApiExceptionLoggerTestConfiguration.class, ProblemDetailFactory.class, TraceIdConfiguration.class,
        CsrfConfiguration.class, SecurityConfig.class, DailyTopicSecurityConfiguration.class})
class DailyTopicControllerTest {

    static final String TOKEN = "test-daily-topic-registration-token-0001";
    private static final String PATH = "/api/v1/internal/daily-topics/2027-01-05";
    private static final LocalDate DATE = LocalDate.of(2027, 1, 5);
    private static final String BODY = "{\"topic\":\"웃었던 순간\",\"message\":\"네컷만화로 남겨보세요!\"}";

    @Autowired private MockMvc mockMvc;
    @MockitoBean private DailyTopicRegistrationService service;
    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private UserRepository users;

    @BeforeEach
    void setUp() {
        when(jwtDecoder.decode(TOKEN)).thenThrow(new BadJwtException("회원 JWT가 아닙니다."));
        when(jwtDecoder.decode("member-token")).thenReturn(Jwt.withTokenValue("member-token")
                .header("alg", "HS256").subject(UUID.randomUUID().toString())
                .issuedAt(Instant.EPOCH).expiresAt(Instant.EPOCH.plusSeconds(1800)).build());
    }

    @Test
    @DisplayName("CSRF 토큰 없이 새 주제는 201, 같은 내용의 재전송은 200으로 응답한다")
    void returnsCreatedThenOk() throws Exception {
        when(service.register(DATE, "웃었던 순간", "네컷만화로 남겨보세요!")).thenReturn(true, false);

        mockMvc.perform(register(TOKEN, BODY)).andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.date").value("2027-01-05"))
                .andExpect(jsonPath("$.topic").value("웃었던 순간"))
                .andExpect(jsonPath("$.message").value("네컷만화로 남겨보세요!"));
        mockMvc.perform(register(TOKEN, BODY)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("다른 내용이 이미 있거나 등록이 마감되면 구분되는 코드로 409를 응답한다")
    void returnsConflicts() throws Exception {
        when(service.register(any(), any(), any())).thenThrow(new DailyTopicAlreadyRegisteredException())
                .thenThrow(new DailyTopicRegistrationClosedException());

        mockMvc.perform(register(TOKEN, BODY)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DAILY_TOPIC_ALREADY_REGISTERED"));
        mockMvc.perform(register(TOKEN, BODY)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DAILY_TOPIC_REGISTRATION_CLOSED"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"member-token", "wrong", "", TOKEN + "x"})
    @DisplayName("전용 토큰이 아니면 회원 토큰이어도 401로 거절한다")
    void rejectsOtherTokens(String token) throws Exception {
        mockMvc.perform(register(token, BODY)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("Authorization 헤더가 없으면 401로 거절한다")
    void rejectsMissingToken() throws Exception {
        mockMvc.perform(put(PATH).contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(service);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/v1/notifications", "/api/v1/admin/categories", PATH})
    @DisplayName("전용 토큰으로 등록 외의 다른 요청은 할 수 없다")
    void tokenOpensOnlyRegistration(String path) throws Exception {
        mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + TOKEN))
                .andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"topic\":\" \",\"message\":\"문구\"}", "{\"topic\":\"주제\",\"message\":\"\"}"})
    @DisplayName("주제나 문구가 비어 있으면 400을 응답한다")
    void rejectsBlankContent(String body) throws Exception {
        mockMvc.perform(register(TOKEN, body)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("길이 제한을 넘거나 날짜 형식이 틀리면 400을 응답한다")
    void rejectsTooLongContentAndInvalidDate() throws Exception {
        String tooLong = "{\"topic\":\"%s\",\"message\":\"문구\"}".formatted("가".repeat(101));

        mockMvc.perform(register(TOKEN, tooLong)).andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/v1/internal/daily-topics/2027-13-01")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + TOKEN)
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        verifyNoInteractions(service);
    }

    private static MockHttpServletRequestBuilder register(String token, String body) {
        return put(PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }
}
