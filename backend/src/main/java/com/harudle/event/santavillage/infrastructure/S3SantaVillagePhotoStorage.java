package com.harudle.event.santavillage.infrastructure;

import com.harudle.event.santavillage.domain.SantaVillagePhoto;
import com.harudle.event.santavillage.service.exception.SantaVillagePhotoUnavailableException;
import com.harudle.generation.config.S3StorageProperties;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

/**
 * 산타마을 사진 전용 저장소. 이벤트 경로 아래 새 키에 쓰기와 그 경로의 조회 주소 발급만 한다.
 * 삭제는 S3 수명 주기 규칙이 맡는다(deploy/scripts/santa_village_photo_lifecycle.sh).
 */
public final class S3SantaVillagePhotoStorage {

    static final String PHOTO_ROOT = "harudle/santa-village-photos/";
    private static final String JPEG_CONTENT_TYPE = "image/jpeg";
    private static final String UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final String bucket;
    private final String photoPrefix;
    private final Pattern photoKeyPattern;
    private final Duration accessUrlTtl;

    public S3SantaVillagePhotoStorage(S3Client s3Client, S3Presigner s3Presigner, S3StorageProperties properties) {
        this.s3Client = Objects.requireNonNull(s3Client, "S3Client가 필요합니다.");
        this.s3Presigner = Objects.requireNonNull(s3Presigner, "S3 Presigner가 필요합니다.");
        Objects.requireNonNull(properties, "S3 저장소 설정이 필요합니다.");
        if (!properties.isEnvironmentMatched() || !properties.isAccessUrlTtlValid()) {
            throw new IllegalArgumentException("산타마을 사진 저장소의 환경과 URL 유효 시간 설정이 올바르지 않습니다.");
        }

        this.bucket = properties.bucket();
        this.photoPrefix = PHOTO_ROOT + properties.environment() + "/";
        this.photoKeyPattern = Pattern.compile(
                Pattern.quote(photoPrefix) + UUID_PATTERN + "/" + UUID_PATTERN + "\\.jpg"
        );
        this.accessUrlTtl = properties.accessUrlTtl();
    }

    public String store(UUID userId, SantaVillagePhoto photo) {
        Objects.requireNonNull(userId, "userId는 필수입니다.");
        Objects.requireNonNull(photo, "사진은 필수입니다.");

        String objectKey = photoPrefix + userId + "/" + UUID.randomUUID() + ".jpg";
        PutObjectRequest request = PutObjectRequest.builder()
                .bucket(bucket)
                .key(objectKey)
                .contentType(JPEG_CONTENT_TYPE)
                .contentLength((long) photo.size())
                .ifNoneMatch("*")
                .build();

        try {
            s3Client.putObject(request, RequestBody.fromBytes(photo.bytes()));
            return objectKey;
        } catch (SdkException exception) {
            throw new SantaVillagePhotoUnavailableException("산타마을 사진 저장에 실패했습니다.", exception);
        }
    }

    public ImageAccessUrl createAccessUrl(String objectKey) {
        if (objectKey == null || !photoKeyPattern.matcher(objectKey).matches()) {
            throw new IllegalArgumentException("현재 환경의 산타마을 사진 경로만 사용할 수 있습니다.");
        }
        GetObjectPresignRequest request = GetObjectPresignRequest.builder()
                .signatureDuration(accessUrlTtl)
                .getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(objectKey).build())
                .build();

        try {
            PresignedGetObjectRequest response = s3Presigner.presignGetObject(request);
            return new ImageAccessUrl(response.url().toURI(), response.expiration());
        } catch (SdkException | URISyntaxException exception) {
            throw new SantaVillagePhotoUnavailableException("산타마을 사진 조회 주소 발급에 실패했습니다.", exception);
        }
    }
}
