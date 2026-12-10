package com.harudle.event.santavillage.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.event.santavillage.domain.SantaVillagePhoto;
import com.harudle.event.santavillage.service.exception.SantaVillagePhotoUnavailableException;
import com.harudle.generation.config.S3StorageProperties;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.util.unit.DataSize;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

class S3SantaVillagePhotoStorageTest {

    private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final String OBJECT_KEY = "harudle/santa-village-photos/dev/" + USER_ID
            + "/22222222-2222-2222-2222-222222222222.jpg";
    private static final byte[] JPEG_BYTES = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10};

    private final S3Client s3Client = mock(S3Client.class);
    private final S3Presigner s3Presigner = mock(S3Presigner.class);
    private final S3SantaVillagePhotoStorage storage = storage("dev", s3Presigner);

    @ParameterizedTest
    @ValueSource(strings = {"dev", "prod"})
    @DisplayName("현재 환경과 회원 아래 새 jpg 경로에 덮어쓰기 없이 저장한다")
    void storesJpegUnderEventPrefix(String environment) throws IOException {
        String key = storage(environment, s3Presigner).store(USER_ID, SantaVillagePhoto.of(JPEG_BYTES));

        ArgumentCaptor<PutObjectRequest> requestCaptor = ArgumentCaptor.forClass(PutObjectRequest.class);
        ArgumentCaptor<RequestBody> bodyCaptor = ArgumentCaptor.forClass(RequestBody.class);
        verify(s3Client).putObject(requestCaptor.capture(), bodyCaptor.capture());
        PutObjectRequest request = requestCaptor.getValue();
        assertThat(key).matches("harudle/santa-village-photos/" + environment + "/" + USER_ID
                + "/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg");
        assertThat(request.bucket()).isEqualTo("test-bucket");
        assertThat(request.key()).isEqualTo(key);
        assertThat(request.contentType()).isEqualTo("image/jpeg");
        assertThat(request.contentLength()).isEqualTo((long) JPEG_BYTES.length);
        assertThat(request.ifNoneMatch()).isEqualTo("*");
        assertThat(request.acl()).isNull();
        try (InputStream stream = bodyCaptor.getValue().contentStreamProvider().newStream()) {
            assertThat(stream.readAllBytes()).containsExactly(JPEG_BYTES);
        }
        verifyNoInteractions(s3Presigner);
    }

    @Test
    @DisplayName("같은 회원이 다시 올려도 이전 경로를 재사용하지 않는다")
    void usesNewKeyForEachUpload() {
        SantaVillagePhoto photo = SantaVillagePhoto.of(JPEG_BYTES);

        assertThat(storage.store(USER_ID, photo)).isNotEqualTo(storage.store(USER_ID, photo));
    }

    @Test
    @DisplayName("공개 메서드는 저장과 조회 주소 발급 두 가지뿐이다")
    void exposesOnlyStoreAndPresign() {
        assertThat(Arrays.stream(S3SantaVillagePhotoStorage.class.getDeclaredMethods())
                .filter(method -> Modifier.isPublic(method.getModifiers()))
                .map(Method::getName))
                .containsExactlyInAnyOrder("store", "createAccessUrl");
    }

    @ParameterizedTest
    @MethodSource("foreignKeys")
    @DisplayName("다른 환경, 다른 이미지 경로, 잘못된 모양의 키에는 조회 주소를 발급하지 않는다")
    void rejectsForeignKeys(String key) {
        assertThatThrownBy(() -> storage.createAccessUrl(key)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(s3Client, s3Presigner);
    }

    @ParameterizedTest
    @ValueSource(strings = {"dev", "prod"})
    @DisplayName("설정한 유효 시간으로 서명된 https GET 주소와 만료 시각을 발급한다")
    void createsPresignedUrlWithoutNetworkCall(String environment) {
        try (S3Presigner presigner = S3Presigner.builder()
                .region(Region.AP_NORTHEAST_2)
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create("test-key", "test-secret")
                ))
                .build()) {
            String key = OBJECT_KEY.replace("/dev/", "/" + environment + "/");
            Instant before = Instant.now();

            ImageAccessUrl result = storage(environment, presigner).createAccessUrl(key);

            Duration ttl = Duration.ofMinutes(15);
            assertThat(result.url().getScheme()).isEqualTo("https");
            assertThat(result.url().getHost()).isEqualTo("test-bucket.s3.ap-northeast-2.amazonaws.com");
            assertThat(result.url().getPath()).isEqualTo("/" + key);
            assertThat(result.url().getQuery()).contains("X-Amz-Expires=900", "X-Amz-Signature=");
            assertThat(result.expiresAt()).isBetween(before.plus(ttl), Instant.now().plus(ttl));
            verifyNoInteractions(s3Client);
        }
    }

    @Test
    @DisplayName("업로드 실패는 사용할 수 없음 예외로 원인과 함께 전달한다")
    void translatesUploadFailure() {
        S3Exception failure = (S3Exception) S3Exception.builder().statusCode(503).message("upload failed").build();
        when(s3Client.putObject(any(PutObjectRequest.class), any(RequestBody.class))).thenThrow(failure);

        assertThatThrownBy(() -> storage.store(USER_ID, SantaVillagePhoto.of(JPEG_BYTES)))
                .isInstanceOf(SantaVillagePhotoUnavailableException.class)
                .hasCause(failure);
    }

    @Test
    @DisplayName("조회 주소 발급 실패는 사용할 수 없음 예외로 원인과 함께 전달한다")
    void translatesPresignFailure() {
        SdkClientException failure = SdkClientException.create("presign failed");
        when(s3Presigner.presignGetObject(any(GetObjectPresignRequest.class))).thenThrow(failure);

        assertThatThrownBy(() -> storage.createAccessUrl(OBJECT_KEY))
                .isInstanceOf(SantaVillagePhotoUnavailableException.class)
                .hasCause(failure);
    }

    @Test
    @DisplayName("잘못된 환경으로 사진 저장소를 구성할 수 없다")
    void rejectsInvalidEnvironment() {
        assertThatThrownBy(() -> storage("staging", s3Presigner)).isInstanceOf(IllegalArgumentException.class);
    }

    private static Stream<String> foreignKeys() {
        return Stream.of(
                null,
                "",
                OBJECT_KEY.replace("/dev/", "/prod/"),
                OBJECT_KEY.replace("santa-village-photos", "profile-images"),
                OBJECT_KEY.replace("santa-village-photos/dev", "generated/diary-images/dev"),
                "harudle/profile-images/dev/" + USER_ID + "/22222222-2222-2222-2222-222222222222.webp",
                "https://example.com/" + OBJECT_KEY,
                "/" + OBJECT_KEY,
                OBJECT_KEY.replace(USER_ID.toString(), ".."),
                OBJECT_KEY.replace(USER_ID.toString(), "../../profile-images/dev/" + USER_ID),
                OBJECT_KEY.replace(USER_ID.toString(), "AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA"),
                OBJECT_KEY.replace(".jpg", ".webp"),
                OBJECT_KEY + "?download=true",
                OBJECT_KEY.replace("/dev/", "/dev//"),
                OBJECT_KEY.replace("/dev/", "/dev-other/"),
                "harudle/santa-village-photos/dev/" + USER_ID + "/"
        );
    }

    private S3SantaVillagePhotoStorage storage(String environment, S3Presigner presigner) {
        return new S3SantaVillagePhotoStorage(s3Client, presigner, new S3StorageProperties(
                "test-bucket", "ap-northeast-2", environment,
                "harudle/generated/diary-images/" + environment,
                "harudle/references/generation/" + environment,
                DataSize.ofMegabytes(20), Duration.ofMinutes(15)
        ));
    }
}
