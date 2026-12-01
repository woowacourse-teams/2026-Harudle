package com.harudle.search.service.port;

import java.util.UUID;

public interface FeedSearchOutbox {

    void enqueueIndex(UUID feedId);

    void enqueueDelete(UUID feedId);
}
