package com.harudle.search.service.port;

import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import java.util.Optional;
import java.util.UUID;

public interface FeedSearchDocumentStore {

    /** 차단은 보는 사람마다 달라 여기서 거르지 않고 검색할 때 거른다. */
    Optional<String> findIndexableImageKey(UUID feedId);

    void save(UUID feedId, DescribedImage described, EmbeddedText embedded, String embeddingTextVersion);

    void delete(UUID feedId);
}
