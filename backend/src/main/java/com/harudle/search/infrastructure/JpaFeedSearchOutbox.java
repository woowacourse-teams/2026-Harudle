package com.harudle.search.infrastructure;

import com.harudle.search.service.port.FeedSearchOutbox;
import jakarta.persistence.EntityManager;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JpaFeedSearchOutbox implements FeedSearchOutbox {

    private static final String ENQUEUE = """
            INSERT INTO feed_search_outbox (id, feed_id, action)
            VALUES (gen_random_uuid(), :feedId, :action)
            """;
    private static final String ENQUEUE_INDEX_FOR_DIARY = """
            INSERT INTO feed_search_outbox (id, feed_id, action)
            SELECT gen_random_uuid(), f.id, 'INDEX'
            FROM feeds f
            WHERE f.diary_id = (SELECT target.diary_id FROM feeds target WHERE target.id = :feedId)
              AND f.deleted_at IS NULL
            """;

    private final EntityManager entityManager;

    JpaFeedSearchOutbox(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void enqueueIndex(UUID feedId) {
        enqueue(feedId, "INDEX");
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void enqueueDelete(UUID feedId) {
        enqueue(feedId, "DELETE");
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void enqueueIndexForDiaryOf(UUID feedId) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        entityManager.createNativeQuery(ENQUEUE_INDEX_FOR_DIARY)
                .setParameter("feedId", feedId)
                .executeUpdate();
    }

    private void enqueue(UUID feedId, String action) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        entityManager.createNativeQuery(ENQUEUE)
                .setParameter("feedId", feedId)
                .setParameter("action", action)
                .executeUpdate();
    }
}
