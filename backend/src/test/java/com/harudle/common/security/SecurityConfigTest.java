package com.harudle.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.harudle.TestcontainersConfiguration;
import com.harudle.auth.application.AccessTokenService;
import com.harudle.auth.domain.User;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.auth.infrastructure.oauth.OAuthLoginFailureHandler;
import com.harudle.auth.infrastructure.oauth.KakaoUnlinkClient;
import com.harudle.auth.infrastructure.oauth.GoogleTokenRevocationClient;
import com.harudle.auth.infrastructure.oauth.GoogleWithdrawalCallbackHandler;
import com.harudle.auth.infrastructure.oauth.AppleNotificationVerifier;
import com.jayway.jsonpath.JsonPath;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientService;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.util.MultiValueMap;
import org.springframework.web.util.UriComponentsBuilder;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(properties = "HARUDLE_API_DOCUMENTATION_ENABLED=true")
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, SecurityTestController.class})
@TestPropertySource(properties = {
        "BACKEND_BASE_URL=http://localhost:8080",
        "server.servlet.session.cookie.same-site=none",
        "server.servlet.session.cookie.secure=true",
        "app.auth.failure-redirect=http://localhost:5173/auth/callback?error=oauth_failed",
        "app.auth.success-redirect=http://localhost:5173/auth/callback"
})
class SecurityConfigTest {

    @DynamicPropertySource
    static void configureApple(DynamicPropertyRegistry registry) throws Exception {
        var key = new ECKeyGenerator(Curve.P_256).generate();
        var path = Files.createTempFile("harudle-apple-test-", ".p8");
        path.toFile().deleteOnExit();
        String encoded = Base64.getEncoder().encodeToString(key.toECPrivateKey().getEncoded());
        Files.writeString(path, "-----BEGIN PRIVATE KEY-----\n" + encoded + "\n-----END PRIVATE KEY-----\n");
        registry.add("app.auth.apple.enabled", () -> "true");
        registry.add("app.auth.apple.client-id", () -> "com.harudle.web");
        registry.add("app.auth.apple.team-id", () -> "test-team");
        registry.add("app.auth.apple.key-id", () -> "test-key");
        registry.add("app.auth.apple.private-key-path", path::toString);
        registry.add("app.auth.apple.redirect-uri", () -> "https://www.harudle.com/login/oauth2/code/apple");
    }

    @MockitoSpyBean
    private OAuthLoginFailureHandler oAuthLoginFailureHandler;

    @MockitoSpyBean
    private KakaoUnlinkClient kakaoUnlinkClient;

    @MockitoSpyBean
    private GoogleTokenRevocationClient googleTokenRevocationClient;

    @MockitoSpyBean
    private AppleNotificationVerifier appleNotificationVerifier;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AccessTokenService accessTokenService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired private OAuth2AuthorizedClientService authorizedClients;
    @Autowired private ClientRegistrationRepository registrations;
    @Autowired private GoogleWithdrawalCallbackHandler withdrawalCallback;

    @AfterEach
    void tearDown() {
        userRepository.deleteAll();
    }

    @Test
    @DisplayName("프로필 조회 응답의 만료 시각과 주소 발급 실패를 문서화한다")
    void documentsProfileImageExpiryAndReadFailure() throws Exception {
        String image = "$.components.schemas.CurrentUserResponse.properties.profileImageUrlExpiresAt";
        mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
                .andExpect(jsonPath(image + ".format")
                        .value("date-time"))
                .andExpect(jsonPath(image + ".nullable")
                        .value(true))
                .andExpect(jsonPath("$.components.schemas.Author.properties.profileImageUrlExpiresAt.format")
                        .value("date-time"))
                .andExpect(jsonPath("$.paths['/api/v1/me'].get.responses['503'].content['application/problem+json']"
                        + ".examples.PROFILE_IMAGE_STORAGE_ERROR.value.code").value("PROFILE_IMAGE_STORAGE_ERROR"));
    }

    @Test
    @DisplayName("Access Token 없이 보호 API에 접근할 수 없다")
    void rejectsUnauthenticatedApiRequest() throws Exception {
        mockMvc.perform(get("/api/v1/test-auth"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.type").value("urn:harudle:problem:unauthorized"))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("DB에 존재하지 않는 사용자는 관리자 API에 접근할 수 없다")
    void rejectsUnknownUserFromAdminApi() throws Exception {
        mockMvc.perform(get("/api/v1/admin/test")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(UUID.randomUUID())))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("인증된 일반 사용자는 관리자 API에 접근할 수 없다")
    void rejectsRegularUserFromAdminApi() throws Exception {
        User user = saveUser("security-user@harudle.example", "일반 사용자");

        mockMvc.perform(get("/api/v1/admin/test")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(user.getId())))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("인증된 관리자는 관리자 API에 접근할 수 있다")
    void acceptsAdminApiRequestForAdminUser() throws Exception {
        User admin = saveUser("security-admin@harudle.example", "관리자");
        grantAdminRole(admin);

        mockMvc.perform(get("/api/v1/admin/test")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(admin.getId())))
                .andExpect(status().isOk())
                .andExpect(content().string("admin"));
    }

    @Test
    @DisplayName("JSESSIONID만으로 보호 API에 접근할 수 없다")
    void rejectsSessionOnlyApiRequest() throws Exception {
        MockHttpSession session = new MockHttpSession();
        session.setAttribute("oauth2-authorization-request", "temporary-state");

        mockMvc.perform(get("/api/v1/test-auth").session(session))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("유효한 Access Token으로 보호 API에 접근할 수 있다")
    void acceptsValidAccessToken() throws Exception {
        String accessToken = issueAccessToken(saveUser("security@example.com", "회원").getId());

        MvcResult result = mockMvc.perform(get("/api/v1/test-auth")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(content().string("authenticated"))
                .andReturn();

        assertThat(result.getRequest().getSession(false)).isNull();
    }

    @Test
    @DisplayName("구글 탈퇴 인증을 취소하면 일반 로그인 대신 탈퇴 실패로 돌아간다")
    void googleWithdrawalCancellationReturnsWithdrawalFailure() throws Exception {
        User user = saveUser("withdraw@example.com", "회원");
        jdbcTemplate.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'GOOGLE', ?)",
                user.getId(), "google-withdraw-test");
        MvcResult start = mockMvc.perform(post("/api/v1/me/withdrawal")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(user.getId())))
                .andExpect(status().isOk()).andReturn();
        String url = JsonPath.read(start.getResponse().getContentAsString(), "$.authorizationUrl");
        String requestId = UriComponentsBuilder.fromUriString(url).build().getQueryParams().getFirst("withdrawal");
        MockHttpSession session = (MockHttpSession) start.getRequest().getSession(false);
        MvcResult authorization = mockMvc.perform(get("/oauth2/authorization/google")
                        .session(session).param("withdrawal", requestId))
                .andExpect(status().is3xxRedirection()).andReturn();
        String state = UriComponentsBuilder.fromUriString(authorization.getResponse().getRedirectedUrl())
                .build().getQueryParams().getFirst("state");
        state = URLDecoder.decode(state, StandardCharsets.UTF_8);

        mockMvc.perform(get("/login/oauth2/code/google").session(session)
                        .param("error", "access_denied").param("state", state))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/withdrawal/callback?withdrawal=failed"));
        assertThat(userRepository.existsById(user.getId())).isTrue();
    }

    @Test
    @DisplayName("구글 재인증 결과가 같은 회원이면 공통 탈퇴를 마치고 성공을 반환한다")
    void googleWithdrawalFinishesAfterVerifiedCallback() throws Exception {
        User user = saveUser("google-withdraw@example.com", "회원");
        String googleSubject = "google-withdraw-success";
        jdbcTemplate.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'GOOGLE', ?)",
                user.getId(), googleSubject);
        MvcResult start = mockMvc.perform(post("/api/v1/me/withdrawal")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(user.getId())))
                .andExpect(status().isOk()).andReturn();
        String url = JsonPath.read(start.getResponse().getContentAsString(), "$.authorizationUrl");
        String requestId = UriComponentsBuilder.fromUriString(url).build().getQueryParams().getFirst("withdrawal");
        MockHttpSession session = (MockHttpSession) start.getRequest().getSession(false);
        MvcResult authorization = mockMvc.perform(get("/oauth2/authorization/google")
                        .session(session).param("withdrawal", requestId))
                .andExpect(status().is3xxRedirection()).andReturn();
        String state = URLDecoder.decode(UriComponentsBuilder.fromUriString(authorization.getResponse().getRedirectedUrl())
                .build().getQueryParams().getFirst("state"), StandardCharsets.UTF_8);
        Instant now = Instant.now();
        var idToken = new OidcIdToken("id-token", now, now.plusSeconds(300), Map.of("sub", googleSubject));
        var authorities = List.of(new SimpleGrantedAuthority("ROLE_USER"));
        var googleUser = new DefaultOidcUser(authorities, idToken);
        var authentication = new OAuth2AuthenticationToken(googleUser, authorities, "google");
        var token = new OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, "google-token", now, now.plusSeconds(300));
        var authorized = new OAuth2AuthorizedClient(registrations.findByRegistrationId("google"), googleSubject, token);
        authorizedClients.saveAuthorizedClient(authorized, authentication);
        doNothing().when(googleTokenRevocationClient).revoke("google-token");
        var callback = new MockHttpServletRequest();
        callback.setSession(session);
        callback.setParameter("state", state);
        var response = new MockHttpServletResponse();

        assertThat(withdrawalCallback.success(callback, response, authentication)).isTrue();

        assertThat(response.getRedirectedUrl()).isEqualTo("http://localhost:5173/withdrawal/callback?withdrawal=success");
        assertThat(userRepository.existsById(user.getId())).isFalse();
        OAuth2AuthorizedClient removedClient = authorizedClients.loadAuthorizedClient("google", googleSubject);
        assertThat(removedClient).isNull();
        verify(googleTokenRevocationClient).revoke("google-token");
    }

    @Test
    @DisplayName("카카오 회원도 같은 탈퇴 API로 연결을 해제하고 회원을 삭제한다")
    void kakaoWithdrawalUsesCommonApi() throws Exception {
        User user = saveUser("kakao-withdraw@example.com", "회원");
        jdbcTemplate.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', '123456')",
                user.getId());
        doNothing().when(kakaoUnlinkClient).unlink(123456);

        mockMvc.perform(post("/api/v1/me/withdrawal")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(user.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.appleManualUnlinkRequired").value(false));
        verify(kakaoUnlinkClient).unlink(123456);
        assertThat(userRepository.existsById(user.getId())).isFalse();
    }

    @Test
    @DisplayName("애플 토큰이 없는 회원은 같은 탈퇴 API에서 직접 해제 안내를 받는다")
    void appleWithdrawalWithoutTokenUsesCommonApi() throws Exception {
        User user = saveUser("apple-withdraw@example.com", "회원");
        jdbcTemplate.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'APPLE', ?)",
                user.getId(), "apple-user-without-token");

        mockMvc.perform(post("/api/v1/me/withdrawal")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(user.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.appleManualUnlinkRequired").value(true));
        assertThat(userRepository.existsById(user.getId())).isFalse();
    }

    @Test
    @DisplayName("검증된 애플 연결 해제 알림은 인증 없이 회원 탈퇴를 처리한다")
    void appleRevocationNotificationDeletesMember() throws Exception {
        User user = saveUser("apple-notification@example.com", "회원");
        String subject = "apple-notification-user";
        jdbcTemplate.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'APPLE', ?)",
                user.getId(), subject);
        doReturn(new AppleNotificationVerifier.Event("consent-revoked", subject, Instant.now().plusSeconds(1)))
                .when(appleNotificationVerifier).verify("signed-payload");

        mockMvc.perform(post("/api/v1/public/apple/notifications").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"payload\":\"signed-payload\"}"))
                .andExpect(status().isOk());

        assertThat(userRepository.existsById(user.getId())).isFalse();
    }

    @Test
    @DisplayName("잘못된 Access Token으로 보호 API에 접근할 수 없다")
    void rejectsInvalidAccessToken() throws Exception {
        mockMvc.perform(get("/api/v1/test-auth")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer invalid-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("공개 API는 Access Token 없이 접근할 수 있다")
    void allowsPublicApi() throws Exception {
        mockMvc.perform(get("/api/v1/public/test"))
                .andExpect(status().isOk())
                .andExpect(content().string("public"));
    }

    @Test
    @DisplayName("이미지 로드 실패 집계는 Access Token이 필요하다")
    void protectsImageLoadFailureTelemetry() throws Exception {
        String path = "/api/v1/telemetry/image-load-failures/timeline";

        mockMvc.perform(post(path))
                .andExpect(status().isUnauthorized());

        String accessToken = issueAccessToken(saveUser("telemetry@example.com", "회원").getId());
        mockMvc.perform(post(path)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("내부 Prometheus 수집 경로만 인증 없이 조회할 수 있다")
    void exposesOnlyPrometheusActuatorEndpoint() throws Exception {
        mockMvc.perform(get("/actuator/prometheus"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("jvm_memory_used_bytes")));

        mockMvc.perform(get("/actuator/env"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/actuator/env")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(UUID.randomUUID())))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Scalar 문서는 Access Token 없이 접근할 수 있다")
    void allowsScalarWithoutAccessToken() throws Exception {
        mockMvc.perform(get("/scalar"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("OpenAPI 문서는 Access Token 없이 접근할 수 있다")
    void allowsOpenApiDocsWithoutAccessToken() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON));
    }

    @Test
    @DisplayName("OpenAPI 문서에 CSRF 입력 방식과 변경 API의 성공 응답을 명시한다")
    void documentsCsrfAndMutationSuccessResponses() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components.securitySchemes.csrfToken.type").value("apiKey"))
                .andExpect(jsonPath("$.components.securitySchemes.csrfToken.in").value("header"))
                .andExpect(jsonPath("$.components.securitySchemes.csrfToken.name").value("X-XSRF-TOKEN"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/guest/session'].post.security[0].csrfToken").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.security[0].csrfToken").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/auth/refresh'].post.security[0].csrfToken").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/auth/logout'].post.security[0].csrfToken").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/telemetry/image-load-failures/timeline'].post"
                        + ".security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['200']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['202']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['201']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['200']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['202']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['201']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}'].delete.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}'].delete.responses['503']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/feeds'].post.responses['201']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/feeds'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/feeds'].post.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/feeds'].post.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/feeds/{feedId}'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/feeds/{feedId}'].delete.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/feeds/{feedId}'].delete.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/feeds/{feedId}'].delete.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}'].delete.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}/share-link']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/public/shares/{shareId}']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/auth/logout'].post.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/guest/session'].post.responses['204']").exists());
    }

    @Test
    @DisplayName("기본 프로필 이미지 변경 문서에 인증, 번호 범위와 응답을 명시한다")
    void documentsDefaultProfileImageChange() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.responses['200']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.responses['400'].content"
                        + "['application/problem+json'].examples.VALIDATION_ERROR.value.code")
                        .value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].patch.responses['409'].content"
                        + "['application/problem+json'].examples.PUBLIC_PROFILE_NOT_ASSIGNED.value.code")
                        .value("PUBLIC_PROFILE_NOT_ASSIGNED"))
                .andExpect(jsonPath("$.components.schemas.ChangeDefaultProfileImageRequest.required")
                        .value(hasItem("imageCode")))
                .andExpect(jsonPath("$.components.schemas.ChangeDefaultProfileImageRequest.properties.imageCode.minimum")
                        .value(1))
                .andExpect(jsonPath("$.components.schemas.ChangeDefaultProfileImageRequest.properties.imageCode.maximum")
                        .value(10));
    }

    @Test
    @DisplayName("개인 사진 업로드 문서에 multipart 요청과 인증 및 성공과 실패 응답을 명시한다")
    void documentsProfileImageUpload() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.requestBody.required").value(true))
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.requestBody.content"
                        + "['multipart/form-data']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.responses['200']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.responses['413'].content"
                        + "['application/problem+json'].schema['$ref']")
                        .value("#/components/schemas/HarudleProblemDetail"))
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.responses['415']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile-image'].post.responses['503'].content"
                        + "['application/problem+json'].examples.PROFILE_IMAGE_STORAGE_ERROR.value.code")
                        .value("PROFILE_IMAGE_STORAGE_ERROR"));
    }

    @Test
    @DisplayName("통합 프로필 문서에 선택 가능한 multipart 항목과 인증 및 응답을 명시한다")
    void documentsCombinedProfileChange() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile'].patch.security[0].bearerAuth").isArray())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile'].patch.security[0].csrfToken").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile'].patch.responses['204']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/me/profile'].patch.responses['409'].content"
                        + "['application/problem+json'].examples.NICKNAME_ALREADY_IN_USE.value.code")
                        .value("NICKNAME_ALREADY_IN_USE"))
                .andExpect(jsonPath("$.paths['/api/v1/me/profile'].patch.requestBody.content"
                        + "['multipart/form-data'].schema['$ref']").value("#/components/schemas/ChangeProfileRequest"))
                .andExpect(jsonPath("$.components.schemas.ChangeProfileRequest.required").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.ChangeProfileRequest.properties.nickname").exists())
                .andExpect(jsonPath("$.components.schemas.ChangeProfileRequest.properties.imageCode.minimum").value(1))
                .andExpect(jsonPath("$.components.schemas.ChangeProfileRequest.properties.imageCode.maximum").value(10))
                .andExpect(jsonPath("$.components.schemas.ChangeProfileRequest.properties.image.format")
                        .value("binary"));
    }

    @Test
    @DisplayName("OpenAPI 문서에 API별 Problem Details 코드와 예시를 명시한다")
    void documentsApiErrorResponses() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components.schemas.HarudleProblemDetail.properties.code.type")
                        .value("string"))
                .andExpect(jsonPath("$.components.schemas.HarudleProblemDetail.properties.traceId.type")
                        .value("string"))
                .andExpect(jsonPath("$.components.schemas.HarudleProblemDetail.properties.errors.items['$ref']")
                        .value("#/components/schemas/HarudleFieldValidationError"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['200'].description")
                        .value("멱등 재요청의 기존 일기와 생성 상태 반환"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['202'].description")
                        .value("새 일기와 대기 작업 접수 완료"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].description")
                        .value(startsWith("잘못된 요청\n\n| 오류 코드 | 예시 메시지 |")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].description")
                        .value(containsString("| `VALIDATION_ERROR` | 요청 값이 올바르지 않습니다. |")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].description")
                        .value(containsString("| `INVALID_IDEMPOTENCY_KEY` | Idempotency-Key는 UUID 형식의 필수 헤더입니다. |")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['401'].description")
                        .value(startsWith("인증 정보가 없거나 유효하지 않음")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['409'].description")
                        .value(startsWith("요청이 현재 상태와 충돌함")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['409'].description")
                        .value(containsString("| `IDEMPOTENCY_KEY_CONFLICT` | 동일한 멱등성 키가 다른 요청에 사용되었습니다. |")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['409'].content"
                        + "['application/problem+json'].examples.GENERATION_IN_PROGRESS").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['500'].description")
                        .value(startsWith("서버 내부 오류")))
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations/restore-image/upload'].post"
                        + ".responses['413'].description")
                        .value(startsWith("요청 본문 크기 초과")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['429'].description")
                        .value(startsWith("오늘 이미지 생성 한도 초과")))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].schema['$ref']")
                        .value("#/components/schemas/HarudleProblemDetail"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].examples.VALIDATION_ERROR.value.code")
                        .value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].examples.INVALID_IDEMPOTENCY_KEY.value.code")
                        .value("INVALID_IDEMPOTENCY_KEY"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['429'].headers"
                        + "['Retry-After'].schema.type").value("integer"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['500'].content"
                        + "['application/problem+json'].examples.INTERNAL_SERVER_ERROR.value.code")
                        .value("INTERNAL_SERVER_ERROR"))
                .andExpect(jsonPath("$.paths['/api/v1/auth/csrf'].get.responses['500'].content"
                        + "['application/problem+json'].examples.INTERNAL_SERVER_ERROR.value.code")
                        .value("INTERNAL_SERVER_ERROR"))
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations/restore-image/upload'].post"
                        + ".responses['413'].content['application/problem+json']"
                        + ".examples['이미지 크기 초과'].value.code")
                        .value("PAYLOAD_TOO_LARGE"))
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations/restore-image/upload'].post"
                        + ".responses['503'].content['application/problem+json']"
                        + ".examples['복구 작업 대기 중단'].value.code")
                        .value("HTTP_503"))
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}'].delete.responses['204']")
                        .exists())
                .andExpect(jsonPath("$.paths['/api/v1/diaries/{diaryId}'].delete.responses['404']")
                        .doesNotExist());
    }

    @Test
    @DisplayName("생성 오류 예시에 실제 회원과 게스트 행동 안내를 구분하고 일반 오류에는 추가하지 않는다")
    void documentsGenerationErrorActions() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].examples.AI_CONTENT_BLOCKED.value.action")
                        .value("작성한 내용으로 생성할 수 없어요. 내용을 바꿔 다시 시도해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].examples.AI_CONTENT_BLOCKED.value.action")
                        .value("작성한 내용으로 생성할 수 없어요. 내용을 바꾼 뒤 로그인해서 다시 생성해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['504'].content"
                        + "['application/problem+json'].examples.AI_PROVIDER_TIMEOUT.value.action")
                        .value("생성 시간이 초과됐어요. 잠시 후 다시 생성해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['504'].content"
                        + "['application/problem+json'].examples.AI_PROVIDER_TIMEOUT.value.action")
                        .value("체험 생성 시간이 초과됐어요. 로그인 후 다시 생성해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['503'].content"
                        + "['application/problem+json'].examples.GENERATION_CAPACITY_EXCEEDED.value.action")
                        .value("현재 요청이 많아요. 잠시 후 다시 시도해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries'].post.responses['503'].content"
                        + "['application/problem+json'].examples.IMAGE_STORAGE_ERROR.value.action")
                        .value("체험 생성에 실패했어요. 로그인 후 다시 생성해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/guest/diaries/{diaryId}'].get.responses['503'].content"
                        + "['application/problem+json'].examples.IMAGE_STORAGE_ERROR.value.action")
                        .value("이미지를 저장하거나 불러오지 못했어요. 잠시 후 다시 시도해 주세요."))
                .andExpect(jsonPath("$.paths['/api/v1/diaries'].post.responses['400'].content"
                        + "['application/problem+json'].examples.VALIDATION_ERROR.value.action").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations/restore-image/upload'].post"
                        + ".responses['503'].content['application/problem+json']"
                        + ".examples['복구 작업 대기 중단'].value.action").doesNotExist());
    }

    @Test
    @DisplayName("OpenAPI 날짜·정수 형식과 조회 필터를 한글로 설명한다")
    void documentsFormatsAndQueryParametersInKorean() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components.schemas.CreateDiaryResponse.properties.diaryDate.description")
                        .value("일기 날짜 (YYYY-MM-DD)"))
                .andExpect(jsonPath("$.components.schemas.CreateDiaryResponse.properties.createdAt.description")
                        .value("일기 생성 시각 (RFC 3339)"))
                .andExpect(jsonPath("$.components.schemas.AdminGenerationHistoryResponse.properties.page.description")
                        .value("32비트 정수"))
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations'].get.parameters"
                        + "[?(@.name == 'from')].description").value(hasItem("KST 기준 생성 요청일 시작일 (포함, YYYY-MM-DD)")))
                .andExpect(jsonPath("$.paths['/api/v1/admin/generations'].get.parameters"
                        + "[?(@.name == 'page')].description").value(hasItem("페이지 번호 (0부터 시작)")));
    }

    @Test
    @DisplayName("등록하지 않은 경로는 접근할 수 없다")
    void rejectsUnregisteredPath() throws Exception {
        mockMvc.perform(get("/unregistered")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + issueAccessToken(UUID.randomUUID())))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.type").value("urn:harudle:problem:forbidden"))
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    @DisplayName("OAuth 로그인 시작 요청은 OAuth 체인에서 처리한다")
    void redirectsToKakaoAuthorizationPage() throws Exception {
        MvcResult result = mockMvc.perform(get("/oauth2/authorization/kakao"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(
                        HttpHeaders.LOCATION,
                        startsWith("https://kauth.kakao.com/oauth/authorize")
                ))
                .andReturn();

        assertThat(result.getRequest().getSession(false)).isNotNull();
    }

    @Test
    @DisplayName("구글 로그인은 OIDC 범위와 콜백 주소를 전달하고 세션을 생성한다")
    void redirectsToGoogleAuthorizationPage() throws Exception {
        MvcResult result = mockMvc.perform(get("/oauth2/authorization/google"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(
                        HttpHeaders.LOCATION,
                        startsWith("https://accounts.google.com/o/oauth2/v2/auth?")
                ))
                .andReturn();

        MultiValueMap<String, String> parameters = UriComponentsBuilder
                .fromUriString(result.getResponse().getHeader(HttpHeaders.LOCATION))
                .build()
                .getQueryParams();

        assertThat(parameters.getFirst("client_id")).isNotBlank();
        assertThat(parameters.getFirst("response_type")).isEqualTo("code");
        assertThat(URLDecoder.decode(parameters.getFirst("redirect_uri"), StandardCharsets.UTF_8))
                .isEqualTo("http://localhost:8080/login/oauth2/code/google");
        assertThat(URLDecoder.decode(parameters.getFirst("scope"), StandardCharsets.UTF_8).split(" "))
                .containsExactlyInAnyOrder("openid", "email", "profile");
        assertThat(parameters.getFirst("state")).isNotBlank();
        assertThat(parameters.getFirst("nonce")).isNotBlank();
        assertThat(result.getRequest().getSession(false)).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"kakao", "google"})
    @DisplayName("OAuth 콜백의 state가 없으면 실패 URL로 리다이렉트한다")
    void redirectsOAuthCallbackFailure(String registrationId) throws Exception {
        mockMvc.perform(get("/login/oauth2/code/{registrationId}", registrationId)
                        .param("code", "authorization-code"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(
                        HttpHeaders.LOCATION,
                        "http://localhost:5173/auth/callback?error=oauth_failed"
                ))
                .andExpect(cookie().doesNotExist("refresh_token"));
    }

    @Test
    @DisplayName("구글 콜백의 state가 시작 요청과 다르면 로그인을 거절한다")
    void rejectsGoogleCallbackWithMismatchedState() throws Exception {
        MvcResult startResult = mockMvc.perform(get("/oauth2/authorization/google"))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        MockHttpSession session = (MockHttpSession) startResult.getRequest().getSession(false);
        assertThat(session).isNotNull();

        mockMvc.perform(get("/login/oauth2/code/google")
                        .session(session)
                        .param("code", "authorization-code")
                        .param("state", "mismatched-state"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(
                        HttpHeaders.LOCATION,
                        "http://localhost:5173/auth/callback?error=oauth_failed"
                ))
                .andExpect(cookie().doesNotExist("refresh_token"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing-session", "mismatched-state"})
    @DisplayName("Apple POST 콜백은 CSRF 토큰 없이 처리하되 세션 누락과 state 불일치를 거절한다")
    void rejectsInvalidAppleCallback(String scenario) throws Exception {
        MvcResult start = mockMvc.perform(get("/oauth2/authorization/apple"))
                .andExpect(status().is3xxRedirection()).andReturn();
        String state = UriComponentsBuilder.fromUriString(start.getResponse().getHeader(HttpHeaders.LOCATION))
                .build().getQueryParams().getFirst("state");
        state = URLDecoder.decode(state, StandardCharsets.UTF_8);
        var callback = post("/login/oauth2/code/apple").param("code", "test-code");
        if (scenario.equals("mismatched-state")) {
            callback.session((MockHttpSession) start.getRequest().getSession(false))
                    .param("state", "wrong-state");
        } else {
            callback.param("state", state);
        }

        mockMvc.perform(callback)
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/auth/callback?error=oauth_failed"))
                .andExpect(cookie().doesNotExist("refresh_token"));
    }

    @Test
    @DisplayName("올바른 세션과 state의 Apple POST 취소 요청은 CSRF 토큰 없이 사용자 취소로 처리한다")
    void acceptsAppleCancellationWithMatchingState() throws Exception {
        MvcResult start = mockMvc.perform(get("/oauth2/authorization/apple"))
                .andExpect(status().is3xxRedirection()).andReturn();
        String state = UriComponentsBuilder.fromUriString(start.getResponse().getHeader(HttpHeaders.LOCATION))
                .build().getQueryParams().getFirst("state");
        state = URLDecoder.decode(state, StandardCharsets.UTF_8);

        mockMvc.perform(post("/login/oauth2/code/apple")
                        .session((MockHttpSession) start.getRequest().getSession(false))
                        .param("state", state).param("error", "user_cancelled_authorize"))
                .andExpect(status().is3xxRedirection())
                .andExpect(cookie().doesNotExist("refresh_token"));

        verify(oAuthLoginFailureHandler).onAuthenticationFailure(any(), any(), argThat(exception ->
                exception instanceof OAuth2AuthenticationException oauthException
                        && "user_cancelled_authorize".equals(oauthException.getError().getErrorCode())));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/login/oauth2/code/google", "/login/oauth2/code/kakao",
            "/login/oauth2/code/apple/extra", "/api/v1/auth/refresh", "/api/v1/auth/logout",
            "/api/v1/guest/session"})
    @DisplayName("Apple 콜백 이외의 POST에는 기존 CSRF 보호를 유지한다")
    void keepsCsrfProtectionOutsideAppleCallback(String path) throws Exception {
        mockMvc.perform(post(path)).andExpect(status().isForbidden());
    }

    private User saveUser(String email, String name) {
        return userRepository.saveAndFlush(new User(email, name, Instant.now()));
    }

    private void grantAdminRole(User user) {
        jdbcTemplate.update("UPDATE users SET role = 'ADMIN' WHERE id = ?", user.getId());
    }

    private String issueAccessToken(UUID userId) {
        return accessTokenService.issue(
                userId,
                UUID.randomUUID(),
                Instant.now()
        ).accessToken();
    }
}
