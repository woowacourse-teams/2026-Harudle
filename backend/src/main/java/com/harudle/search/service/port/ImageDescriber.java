package com.harudle.search.service.port;

import com.harudle.search.domain.SearchDocument.VlmDescription;

public interface ImageDescriber {

    DescribedImage describe(FeedImage image);

    record DescribedImage(VlmDescription description, String model, String promptHash) {
    }
}
