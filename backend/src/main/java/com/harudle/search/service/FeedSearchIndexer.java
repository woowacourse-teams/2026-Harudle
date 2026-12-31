package com.harudle.search.service;

import com.harudle.search.service.port.FeedImage;
import com.harudle.search.service.port.FeedImageReader;
import com.harudle.search.service.port.FeedSearchDocumentStore;
import com.harudle.search.service.port.ImageDescriber;
import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import com.harudle.search.service.port.TextEmbedder;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

// 같은 피드의 일이 순서 없이 쌓여도 처리 시점의 공개 상태로 판단한다. 설명과 임베딩이 둘 다 성공해야 저장한다.
public class FeedSearchIndexer {

    public enum Action {
        INDEX, DELETE
    }

    private final FeedSearchDocumentStore documents;
    private final FeedImageReader images;
    private final ImageDescriber describer;
    private final TextEmbedder embedder;
    private final SearchIndexRefreshSignal refresh;

    public FeedSearchIndexer(FeedSearchDocumentStore documents, FeedImageReader images, ImageDescriber describer,
            TextEmbedder embedder, SearchIndexRefreshSignal refresh) {
        this.documents = Objects.requireNonNull(documents);
        this.images = Objects.requireNonNull(images);
        this.describer = Objects.requireNonNull(describer);
        this.embedder = Objects.requireNonNull(embedder);
        this.refresh = Objects.requireNonNull(refresh);
    }

    public void process(UUID feedId, Action action) {
        Objects.requireNonNull(feedId);
        Optional<String> imageKey = action == Action.INDEX ? documents.findIndexableImageKey(feedId) : Optional.empty();
        if (imageKey.isEmpty()) {
            documents.delete(feedId);
            refresh.markDirty();
            return;
        }
        FeedImage image = images.read(imageKey.get());
        DescribedImage described = describer.describe(image);
        EmbeddedText embedded = embedder.embed(EmbeddingText.of(described.description()));
        documents.save(feedId, described, embedded, EmbeddingText.VERSION);
        refresh.markDirty();
    }
}
