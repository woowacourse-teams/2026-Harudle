package com.harudle.event.santavillage.presentation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.harudle.auth.application.AccessTokenService;
import com.harudle.event.santavillage.infrastructure.S3SantaVillagePhotoStorage;
import com.harudle.generation.config.S3StorageProperties;
import com.harudle.support.MockMvcIntegrationTest;
import io.restassured.module.mockmvc.RestAssuredMockMvc;
import io.restassured.module.mockmvc.response.MockMvcResponse;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.unit.DataSize;
import org.testcontainers.junit.jupiter.Testcontainers;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/** 실제 사진 저장소를 S3 호출만 가짜로 바꿔 붙인다. 저장소가 없는 경우는 SantaVillageApiIntegrationTest가 다룬다. */
@MockMvcIntegrationTest
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class SantaVillagePhotoApiIntegrationTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10};
    private static final S3Client S3 = mock(S3Client.class);
    private static final S3Presigner PRESIGNER = S3Presigner.builder()
            .region(Region.AP_NORTHEAST_2)
            .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
            .build();

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private AccessTokenService accessTokens;
    @TestBean private S3SantaVillagePhotoStorage photoStorage;

    static S3SantaVillagePhotoStorage photoStorage() {
        return new S3SantaVillagePhotoStorage(S3, PRESIGNER, new S3StorageProperties(
                "test-bucket", "ap-northeast-2", "dev",
                "harudle/generated/diary-images/dev", "harudle/references/generation/dev",
                DataSize.ofMegabytes(20), Duration.ofMinutes(15)
        ));
    }

    @BeforeEach
    void setUp() {
        RestAssuredMockMvc.mockMvc(mvc);
        reset(S3);
    }

    @AfterEach
    void tearDown() {
        RestAssuredMockMvc.reset();
    }

    @Test
    @DisplayName("회원이 JPEG를 올리면 이벤트 경로에 저장하고 15분짜리 https 주소와 만료 시각을 201로 준다")
    void storesPhotoAndReturnsShortLivedUrl() {
        UUID owner = member();
        Instant before = Instant.now();

        var response = upload(owner);

        assertThat(response.statusCode()).isEqualTo(201);
        ArgumentCaptor<PutObjectRequest> put = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(S3).putObject(put.capture(), any(RequestBody.class));
        String key = put.getValue().key();
        assertThat(key).startsWith("harudle/santa-village-photos/dev/" + owner + "/").endsWith(".jpg");
        assertThat(put.getValue().ifNoneMatch()).isEqualTo("*");
        URI imageUrl = URI.create(response.jsonPath().getString("imageUrl"));
        assertThat(imageUrl.getScheme()).isEqualTo("https");
        assertThat(imageUrl.getPath()).isEqualTo("/" + key);
        assertThat(imageUrl.getQuery()).contains("X-Amz-Expires=900", "X-Amz-Signature=");
        Instant expiresAt = Instant.parse(response.jsonPath().getString("expiresAt"));
        assertThat(expiresAt).isBetween(before.plus(Duration.ofMinutes(15)), Instant.now().plus(Duration.ofMinutes(15)));
        assertThat(response.jsonPath().getString("expiresAt")).endsWith("Z");
    }

    @Test
    @DisplayName("S3 저장이 실패하면 503으로 알린다")
    void reportsStorageFailure() {
        when(S3.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenThrow(S3Exception.builder().statusCode(500).message("down").build());

        var response = upload(member());

        assertThat(response.statusCode()).isEqualTo(503);
        assertThat(response.jsonPath().getString("code")).isEqualTo("SANTA_VILLAGE_PHOTO_UNAVAILABLE");
    }

    private MockMvcResponse upload(UUID actor) {
        String token = accessTokens.issue(actor, UUID.randomUUID(), Instant.now()).accessToken();
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .multiPart("photo", "village.jpg", JPEG, "image/jpeg").post("/api/v1/santa-villages/photos");
    }

    private UUID member() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name, nickname, profile_image_code) VALUES (?, ?, ?, 1)",
                id, "테스트 회원", "산타" + id.toString().substring(0, 7));
        jdbc.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', ?)",
                id, "santa-" + id);
        return id;
    }
}
