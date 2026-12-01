package com.harudle.search.service.port;

import java.util.UUID;

public interface FeedSearchOutbox {

    void enqueueIndex(UUID feedId);

    void enqueueDelete(UUID feedId);

    /** 이 피드와 같은 일기의 지우지 않은 피드마다 색인할 일을 넣는다. 숨김은 일기 단위로 적용되기 때문이다. */
    void enqueueIndexForDiaryOf(UUID feedId);
}
