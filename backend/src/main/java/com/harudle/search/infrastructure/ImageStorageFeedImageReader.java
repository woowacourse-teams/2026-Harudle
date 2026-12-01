package com.harudle.search.infrastructure;

import com.harudle.generation.diary.service.port.ImageStorage;
import com.harudle.generation.diary.service.port.dto.ReferenceImage;
import com.harudle.search.service.port.FeedImage;
import com.harudle.search.service.port.FeedImageReader;
import java.io.IOException;
import java.io.UncheckedIOException;

public class ImageStorageFeedImageReader implements FeedImageReader {

    private final ImageStorage storage;

    public ImageStorageFeedImageReader(ImageStorage storage) {
        this.storage = storage;
    }

    @Override
    public FeedImage read(String imageObjectKey) {
        ReferenceImage image = storage.load(imageObjectKey);
        try {
            return new FeedImage(image.resource().getContentAsByteArray(), image.mediaType().toString());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
