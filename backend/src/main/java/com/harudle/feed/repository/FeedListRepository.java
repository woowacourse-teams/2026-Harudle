package com.harudle.feed.repository;

import com.harudle.common.testdata.DevTestDataVisibility;
import com.harudle.feed.query.FeedCursor;
import com.harudle.feed.query.FeedSort;
import com.harudle.generation.diary.domain.GenerationStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Repository;

@Repository
public class FeedListRepository {
    private static final String SELECT_ACTIVE = """
            SELECT new com.harudle.feed.repository.FeedSnapshot(
                feed.id, diary.userId, feed.categoryId, generation.imageObjectKey,
                feed.publishedAt, feed.likeCount, feed.commentCount
            )
            FROM Feed feed, Diary diary, DiaryGeneration generation, User author
            WHERE diary.id = feed.diaryId
              AND generation.diaryId = diary.id
              AND author.id = diary.userId
              AND feed.deletedAt IS NULL
              AND diary.deletedAt IS NULL
              AND author.deletedAt IS NULL
              AND generation.status = :succeeded
              AND NOT EXISTS (
                  SELECT block.id FROM UserBlock block
                  WHERE (block.blockerId = :viewerId AND block.blockedId = diary.userId)
                     OR (block.blockerId = diary.userId AND block.blockedId = :viewerId)
              )
              AND NOT EXISTS (SELECT hiddenFeed.id FROM Feed hiddenFeed, ModerationRestriction moderation
                  WHERE hiddenFeed.diaryId = diary.id
                    AND moderation.targetType = com.harudle.moderation.domain.ModerationTargetType.FEED
                    AND moderation.targetId = hiddenFeed.id AND moderation.restricted = true)
            """;
    private static final String AFTER_LATEST = """
            (feed.publishedAt < :cursorPublishedAt
                OR (feed.publishedAt = :cursorPublishedAt AND feed.id < :cursorFeedId))
            """;

    private final EntityManager entityManager;
    private final DevTestDataVisibility visibility;

    public FeedListRepository(EntityManager entityManager, DevTestDataVisibility visibility) {
        this.entityManager = entityManager;
        this.visibility = visibility;
    }

    public List<FeedSnapshot> findAfter(
            FeedSort sort, @Nullable Long categoryId, @Nullable FeedCursor cursor, int limit,
            @Nullable UUID viewerId
    ) {
        return findAfter(sort, categoryId, cursor, limit, viewerId, null);
    }

    public List<FeedSnapshot> findAuthorAfter(UUID authorId, @Nullable FeedCursor cursor, int limit, UUID viewerId) {
        return findAfter(FeedSort.LATEST, null, cursor, limit, viewerId, authorId);
    }

    private List<FeedSnapshot> findAfter(FeedSort sort, @Nullable Long categoryId, @Nullable FeedCursor cursor,
            int limit, @Nullable UUID viewerId, @Nullable UUID authorId) {
        var hql = new StringBuilder(SELECT_ACTIVE);
        if (visibility.enabled()) {
            hql.append(DevTestDataVisibility.VISIBLE_AUTHOR_HQL);
        }
        if (categoryId != null) {
            hql.append(" AND feed.categoryId = :categoryId");
        }
        if (authorId != null) {
            hql.append(" AND diary.userId = :authorId");
        }
        if (cursor != null) {
            hql.append(" AND ");
            if (sort == FeedSort.POPULAR) {
                hql.append("(feed.likeCount < :cursorLikeCount OR (feed.likeCount = :cursorLikeCount AND ")
                        .append(AFTER_LATEST).append("))");
            } else {
                hql.append(AFTER_LATEST);
            }
        }
        hql.append(sort == FeedSort.POPULAR
                ? " ORDER BY feed.likeCount DESC, feed.publishedAt DESC, feed.id DESC"
                : " ORDER BY feed.publishedAt DESC, feed.id DESC");
        TypedQuery<FeedSnapshot> query = entityManager.createQuery(hql.toString(), FeedSnapshot.class)
                .setParameter("succeeded", GenerationStatus.SUCCEEDED).setMaxResults(limit);
        query.setParameter("viewerId", viewerId);
        if (categoryId != null) {
            query.setParameter("categoryId", categoryId);
        }
        if (authorId != null) {
            query.setParameter("authorId", authorId);
        }
        if (cursor != null) {
            query.setParameter("cursorPublishedAt", cursor.publishedAt());
            query.setParameter("cursorFeedId", cursor.feedId());
            if (sort == FeedSort.POPULAR) {
                query.setParameter("cursorLikeCount", cursor.likeCount());
            }
        }
        return query.getResultList();
    }

    /** 검색 결과 피드 ID들 중 이 사람에게 보여도 되는 피드. 공개 기준은 목록과 같고, 순서는 호출자가 정한다. */
    public List<FeedSnapshot> findVisibleByIds(Collection<UUID> feedIds, @Nullable UUID viewerId) {
        if (feedIds.isEmpty()) {
            return List.of();
        }
        var hql = new StringBuilder(SELECT_ACTIVE);
        if (visibility.enabled()) {
            hql.append(DevTestDataVisibility.VISIBLE_AUTHOR_HQL);
        }
        hql.append(" AND feed.id IN :feedIds");
        return entityManager.createQuery(hql.toString(), FeedSnapshot.class)
                .setParameter("succeeded", GenerationStatus.SUCCEEDED)
                .setParameter("viewerId", viewerId)
                .setParameter("feedIds", feedIds)
                .getResultList();
    }
}
