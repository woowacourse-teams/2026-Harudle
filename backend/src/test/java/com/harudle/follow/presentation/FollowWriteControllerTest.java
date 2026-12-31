package com.harudle.follow.presentation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.auth.domain.exception.PublicProfileNotAssignedException;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.auth.presentation.AuthenticatedUserIdResolver;
import com.harudle.common.error.ApiExceptionLoggerTestConfiguration;
import com.harudle.common.error.ProblemDetailFactory;
import com.harudle.common.error.TraceIdConfiguration;
import com.harudle.common.security.CsrfConfiguration;
import com.harudle.common.security.SecurityConfig;
import com.harudle.follow.service.FollowWriteService;
import com.harudle.follow.service.exception.FollowTargetNotFoundException;
import com.harudle.follow.service.exception.InvalidFollowException;
import io.restassured.module.mockmvc.RestAssuredMockMvc;
import io.restassured.module.mockmvc.specification.MockMvcRequestSpecification;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(FollowWriteController.class)
@Import({AuthenticatedUserIdResolver.class, ApiExceptionLoggerTestConfiguration.class, ProblemDetailFactory.class,
        TraceIdConfiguration.class, CsrfConfiguration.class, SecurityConfig.class})
class FollowWriteControllerTest {
    private static final UUID ACTOR = UUID.randomUUID();
    private static final UUID TARGET = UUID.randomUUID();
    private static final String PATH = "/api/v1/users/{userId}/follow";

    @Autowired private MockMvc mockMvc;
    @MockitoBean private FollowWriteService service;
    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private UserRepository users;

    @BeforeEach
    void setUp() {
        RestAssuredMockMvc.mockMvc(mockMvc);
        when(jwtDecoder.decode("valid")).thenReturn(Jwt.withTokenValue("valid").header("alg", "HS256")
                .subject(ACTOR.toString()).build());
    }

    @AfterEach
    void tearDown() {
        RestAssuredMockMvc.reset();
    }

    @Test
    @DisplayName("팔로우와 해제는 Bearer 인증의 회원을 사용하며 204로 응답한다")
    void mutatesUsingAuthenticatedActor() {
        var put = authorized().queryParam("actorId", TARGET).put(PATH, TARGET);
        var delete = authorized().delete(PATH, TARGET);

        assertThat(put.statusCode()).isEqualTo(204);
        assertThat(delete.statusCode()).isEqualTo(204);
        assertThat(put.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        assertThat(delete.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        verify(service).follow(ACTOR, TARGET);
        verify(service).unfollow(ACTOR, TARGET);
    }

    @Test
    @DisplayName("비로그인 요청과 유효하지 않은 Bearer 토큰은 팔로우를 변경할 수 없다")
    void rejectsUnauthenticatedRequests() {
        when(jwtDecoder.decode("invalid")).thenThrow(new BadJwtException("invalid"));
        assertThat(RestAssuredMockMvc.given().put(PATH, TARGET).statusCode()).isEqualTo(401);
        assertThat(RestAssuredMockMvc.given().delete(PATH, TARGET).statusCode()).isEqualTo(401);
        assertThat(RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, "Bearer invalid")
                .put(PATH, TARGET).statusCode()).isEqualTo(401);
        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("정규 UUID 형식이 아닌 대상은 서비스를 호출하기 전에 거절한다")
    void rejectsNonCanonicalTarget() {
        var put = authorized().put(PATH, "1-1-1-1-1");
        var delete = authorized().delete(PATH, "1-1-1-1-1");

        assertThat(put.statusCode()).isEqualTo(400);
        assertThat(delete.statusCode()).isEqualTo(400);
        assertThat(put.jsonPath().getString("code")).isEqualTo("VALIDATION_ERROR");
        assertThat(delete.jsonPath().getString("code")).isEqualTo("VALIDATION_ERROR");
        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("자기 팔로우와 볼 수 없는 대상은 고정된 오류 응답으로 반환한다")
    void mapsBusinessErrors() {
        doThrow(new InvalidFollowException()).when(service).follow(ACTOR, ACTOR);
        doThrow(new FollowTargetNotFoundException()).when(service).follow(ACTOR, TARGET);

        var self = authorized().put(PATH, ACTOR);
        var unavailable = authorized().put(PATH, TARGET);

        assertThat(self.statusCode()).isEqualTo(400);
        assertThat(self.jsonPath().getString("code")).isEqualTo("INVALID_FOLLOW");
        assertThat(unavailable.statusCode()).isEqualTo(404);
        assertThat(unavailable.jsonPath().getString("code")).isEqualTo("FOLLOW_TARGET_NOT_FOUND");
    }

    @Test
    @DisplayName("요청자의 공개 프로필이 없으면 기존 프로필 미배정 오류를 반환한다")
    void mapsUnassignedActorProfile() {
        doThrow(new PublicProfileNotAssignedException()).when(service).follow(ACTOR, TARGET);

        var response = authorized().put(PATH, TARGET);

        assertThat(response.statusCode()).isEqualTo(409);
        assertThat(response.jsonPath().getString("code")).isEqualTo("PUBLIC_PROFILE_NOT_ASSIGNED");
    }

    private MockMvcRequestSpecification authorized() {
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, "Bearer valid");
    }
}
