package com.harudle.event.santavillage.service;

import com.harudle.event.santavillage.domain.SantaVillagePhoto;
import com.harudle.event.santavillage.domain.exception.SantaVillagePhotoInvalidException;
import com.harudle.event.santavillage.infrastructure.S3SantaVillagePhotoStorage;
import com.harudle.event.santavillage.service.exception.SantaVillagePhotoUnavailableException;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/** 앱 갤러리 저장(image.save)에 넘길 짧은 https 주소를 만들기 위해 사진을 올린다. */
@Service
public class SantaVillagePhotoService {

    private static final Logger LOGGER = LoggerFactory.getLogger(SantaVillagePhotoService.class);

    private final ObjectProvider<S3SantaVillagePhotoStorage> storages;

    SantaVillagePhotoService(ObjectProvider<S3SantaVillagePhotoStorage> storages) {
        this.storages = storages;
    }

    public ImageAccessUrl upload(UUID userId, @Nullable MultipartFile file) {
        SantaVillagePhoto photo = read(file);
        S3SantaVillagePhotoStorage storage = storages.getIfAvailable();
        if (storage == null) {
            throw new SantaVillagePhotoUnavailableException("산타마을 사진 저장소가 구성되지 않았습니다.", null);
        }
        try {
            return storage.createAccessUrl(storage.store(userId, photo));
        } catch (SantaVillagePhotoUnavailableException exception) {
            LOGGER.warn("event=santa_village_photo_unavailable cause={}",
                    exception.getCause() == null ? null : exception.getCause().getClass().getSimpleName());
            throw exception;
        }
    }

    private static SantaVillagePhoto read(@Nullable MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > SantaVillagePhoto.MAX_BYTES) {
            throw new SantaVillagePhotoInvalidException();
        }
        try (InputStream input = file.getInputStream()) {
            return SantaVillagePhoto.of(input.readNBytes(SantaVillagePhoto.MAX_BYTES + 1));
        } catch (IOException exception) {
            throw new SantaVillagePhotoInvalidException();
        }
    }
}
