package com.harudle.search.service;

import java.util.concurrent.atomic.AtomicBoolean;

public class SearchIndexRefreshSignal {

    private final AtomicBoolean dirty = new AtomicBoolean(false);

    public void markDirty() {
        dirty.set(true);
    }

    public boolean consume() {
        return dirty.getAndSet(false);
    }
}
