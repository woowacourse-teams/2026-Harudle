package com.harudle.event.santavillage.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

class SantaVillagePhotoStorageConfigurationTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(SantaVillagePhotoStorageConfiguration.class)
            .withBean("s3Client", S3Client.class, () -> mock(S3Client.class))
            .withBean("s3Presigner", S3Presigner.class, () -> mock(S3Presigner.class))
            .withPropertyValues(
                    "harudle.generation.storage.s3.bucket=test-bucket",
                    "harudle.generation.storage.s3.region=ap-northeast-2",
                    "harudle.generation.storage.s3.environment=dev",
                    "harudle.generation.storage.s3.generated-prefix=harudle/generated/diary-images/dev",
                    "harudle.generation.storage.s3.reference-prefix=harudle/references/generation/dev",
                    "harudle.generation.storage.s3.max-object-size=20MB",
                    "harudle.generation.storage.s3.access-url-ttl=15m"
            );

    @Test
    @DisplayName("생성 어댑터가 켜지면 기존 S3 빈으로 사진 저장소를 만든다")
    void createsStorageWhenAdaptersEnabled() {
        runner.withPropertyValues("harudle.generation.adapters.enabled=true")
                .run(context -> assertThat(context).hasNotFailed().hasSingleBean(S3SantaVillagePhotoStorage.class));
    }

    @Test
    @DisplayName("생성 어댑터가 꺼져 있으면 사진 저장소를 만들지 않는다")
    void skipsStorageWhenAdaptersDisabled() {
        runner.withPropertyValues("harudle.generation.adapters.enabled=false")
                .run(context -> assertThat(context).hasNotFailed().doesNotHaveBean(S3SantaVillagePhotoStorage.class));
    }
}
