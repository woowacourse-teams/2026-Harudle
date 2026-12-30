package com.harudle.event.santavillage.infrastructure;

import com.harudle.generation.config.S3StorageProperties;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/** GenerationAdapterConfiguration과 같은 조건에서만 S3 사진 저장소를 만든다. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "harudle.generation.adapters", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(S3StorageProperties.class)
class SantaVillagePhotoStorageConfiguration {

    @Bean
    S3SantaVillagePhotoStorage santaVillagePhotoStorage(
            @Qualifier("s3Client") S3Client s3Client,
            @Qualifier("s3Presigner") S3Presigner s3Presigner,
            S3StorageProperties properties
    ) {
        return new S3SantaVillagePhotoStorage(s3Client, s3Presigner, properties);
    }
}
