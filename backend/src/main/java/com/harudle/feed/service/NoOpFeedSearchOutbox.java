package com.harudle.feed.service;

import com.harudle.search.service.port.FeedSearchOutbox;
import java.util.Objects;
import java.util.UUID;

enum NoOpFeedSearchOutbox implements FeedSearchOutbox {
    INSTANCE;

    @Override
    public void enqueueIndex(UUID feedId) {
        Objects.requireNonNull(feedId);
    }

    @Override
    public void enqueueDelete(UUID feedId) {
        Objects.requireNonNull(feedId);
    }

    @Override
    public void enqueueIndexForDiaryOf(UUID feedId) {
        Objects.requireNonNull(feedId);
    }
}
