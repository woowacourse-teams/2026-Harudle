package com.harudle.comment.infrastructure;

import com.harudle.comment.query.CommentCursor;
import com.harudle.comment.repository.CommentRepository;
import com.harudle.comment.repository.CommentSnapshot;
import com.harudle.common.testdata.DevTestDataVisibility;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class JpaCommentRepository implements CommentRepository {

    private static final String ACTIVE_MEMBER_QUERY = """
            SELECT count(*)
            FROM users u
            WHERE u.id = :userId
              AND u.deleted_at IS NULL
              AND EXISTS (SELECT 1 FROM oauth_accounts a WHERE a.user_id = u.id)
            """;
    private static final String VISIBLE_FEED_QUERY = """
            SELECT count(*)
            FROM feeds f
            JOIN diaries d ON d.id = f.diary_id
            JOIN users feed_author ON feed_author.id = d.user_id
            WHERE f.id = :feedId AND f.deleted_at IS NULL AND d.deleted_at IS NULL
              AND feed_author.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM feeds hidden_feed
                  JOIN moderation_states moderation ON moderation.target_type = 'FEED'
                    AND moderation.target_id = hidden_feed.id AND moderation.restricted
                  WHERE hidden_feed.diary_id = f.diary_id)
            """;
    private static final String FIND_ACTIVE_QUERY = """
            SELECT c.id, c.feed_id, c.author_id, c.content, c.created_at,
                   (c.author_id IS NULL OR comment_author.deleted_at IS NOT NULL) AS author_deleted
            FROM comments c
            LEFT JOIN users comment_author ON comment_author.id = c.author_id
            WHERE c.id = :commentId AND c.deleted_at IS NULL
            """;
    private static final String CREATE_QUERY = """
            INSERT INTO comments (id, feed_id, author_id, content, created_at)
            VALUES (:commentId, :feedId, :authorId, :content, :createdAt)
            RETURNING id, feed_id, author_id, content, created_at, false AS author_deleted
            """;
    private static final String DELETE_QUERY = """
            UPDATE comments
            SET deleted_at = :deletedAt
            WHERE id = :commentId AND feed_id = :feedId AND deleted_at IS NULL
            """;
    private static final String LIST_QUERY = """
            SELECT c.id, c.feed_id, c.author_id, c.content, c.created_at,
                   (c.author_id IS NULL OR comment_author.deleted_at IS NOT NULL) AS author_deleted
            FROM comments c
            LEFT JOIN users comment_author ON comment_author.id = c.author_id
            JOIN feeds f ON f.id = c.feed_id
            JOIN diaries d ON d.id = f.diary_id
            JOIN users feed_author ON feed_author.id = d.user_id
            WHERE c.feed_id = :feedId
              AND c.deleted_at IS NULL AND f.deleted_at IS NULL AND d.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM moderation_states moderation
                  WHERE moderation.target_type = 'COMMENT' AND moderation.target_id = c.id AND moderation.restricted)
              AND feed_author.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM feeds hidden_feed
                  JOIN moderation_states moderation ON moderation.target_type = 'FEED'
                    AND moderation.target_id = hidden_feed.id AND moderation.restricted
                  WHERE hidden_feed.diary_id = f.diary_id)
            """;
    private static final String VISIBLE_FEED_BLOCK_CONDITION = """
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = CAST(:viewerId AS uuid) AND b.blocked_id = d.user_id)
                     OR (b.blocker_id = d.user_id AND b.blocked_id = CAST(:viewerId AS uuid))
              )
            """;
    private static final String VISIBLE_COMMENT_BLOCK_CONDITION = """
              AND NOT EXISTS (
                  SELECT 1 FROM user_blocks b
                  WHERE (b.blocker_id = CAST(:viewerId AS uuid) AND b.blocked_id = c.author_id)
                     OR (b.blocker_id = c.author_id AND b.blocked_id = CAST(:viewerId AS uuid))
              )
            """;
    private static final String WITHDRAWN_COMMENT_BLOCK_CONDITION = """
              AND NOT EXISTS (
                  SELECT 1 FROM withdrawn_comment_hidden_viewers hidden
                  WHERE hidden.comment_id = c.id AND hidden.viewer_id = CAST(:viewerId AS uuid)
              )
            """;
    private static final String AFTER_PREDICATE = """
              AND (c.created_at > :afterCreatedAt
                   OR (c.created_at = :afterCreatedAt AND c.id > :afterId))
            """;
    private static final String ORDER_QUERY = " ORDER BY c.created_at ASC, c.id ASC";
    // 차단 조건은 참여자와 이번 댓글 작성자(:actorId), 참여자와 피드 작성자(:feedAuthorId) 사이의 양방향이다.
    private static final String PUSH_PARTICIPANTS_QUERY = """
            SELECT latest.author_id
            FROM (
                SELECT DISTINCT ON (c.author_id) c.author_id, c.created_at, c.id
                FROM comments c
                JOIN users participant ON participant.id = c.author_id AND participant.deleted_at IS NULL
                WHERE c.feed_id = :feedId AND c.deleted_at IS NULL AND c.author_id IS NOT NULL
                  AND c.author_id <> :actorId AND c.author_id <> :feedAuthorId
                  AND NOT EXISTS (SELECT 1 FROM moderation_states moderation
                      WHERE moderation.target_type = 'COMMENT' AND moderation.target_id = c.id
                        AND moderation.restricted)
                  AND NOT EXISTS (SELECT 1 FROM user_blocks b
                      WHERE (b.blocker_id = c.author_id AND b.blocked_id IN (:actorId, :feedAuthorId))
                         OR (b.blocked_id = c.author_id AND b.blocker_id IN (:actorId, :feedAuthorId)))
                ORDER BY c.author_id, c.created_at DESC, c.id DESC
            ) latest
            ORDER BY latest.created_at DESC, latest.id DESC
            LIMIT :limit
            """;

    private final EntityManager entityManager;
    private final DevTestDataVisibility visibility;

    JpaCommentRepository(EntityManager entityManager, DevTestDataVisibility visibility) {
        this.entityManager = entityManager;
        this.visibility = visibility;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isActiveMember(UUID userId) {
        Objects.requireNonNull(userId, "userId는 필수입니다.");
        return count(ACTIVE_MEMBER_QUERY, "userId", userId) > 0;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean existsVisibleFeed(UUID feedId, @Nullable UUID viewerId) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        String sql = VISIBLE_FEED_QUERY + VISIBLE_FEED_BLOCK_CONDITION;
        if (visibility.enabled()) {
            sql += """
                     AND (feed_author.primary_email IS NULL OR feed_author.primary_email NOT LIKE '%.loadtest.invalid'
                          OR
                    """ + DevTestDataVisibility.TEST_VIEWER_SQL + ")";
        }
        Query query = entityManager.createNativeQuery(sql)
                .setParameter("feedId", feedId).setParameter("viewerId", viewerId);
        return ((Number) query.getSingleResult()).longValue() > 0;
    }

    @Override
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Optional<CommentSnapshot> findActiveById(UUID commentId) {
        Objects.requireNonNull(commentId, "commentId는 필수입니다.");
        List<Object[]> rows = entityManager.createNativeQuery(FIND_ACTIVE_QUERY)
                .setParameter("commentId", commentId).getResultList();
        return rows.stream().map(JpaCommentRepository::snapshot).findFirst();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    @SuppressWarnings("unchecked")
    public CommentSnapshot create(UUID commentId, UUID feedId, UUID authorId, String content, Instant createdAt) {
        Objects.requireNonNull(commentId, "commentId는 필수입니다.");
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        Objects.requireNonNull(authorId, "authorId는 필수입니다.");
        Objects.requireNonNull(content, "content는 필수입니다.");
        Objects.requireNonNull(createdAt, "createdAt은 필수입니다.");
        List<Object[]> rows = entityManager.createNativeQuery(CREATE_QUERY)
                .setParameter("commentId", commentId).setParameter("feedId", feedId)
                .setParameter("authorId", authorId).setParameter("content", content)
                .setParameter("createdAt", createdAt).getResultList();
        return rows.stream().map(JpaCommentRepository::snapshot).findFirst()
                .orElseThrow(() -> new IllegalStateException("댓글 저장 결과를 확인할 수 없습니다."));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean delete(UUID commentId, UUID feedId, Instant deletedAt) {
        Objects.requireNonNull(commentId, "commentId는 필수입니다.");
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        Objects.requireNonNull(deletedAt, "deletedAt은 필수입니다.");
        return entityManager.createNativeQuery(DELETE_QUERY)
                .setParameter("commentId", commentId).setParameter("feedId", feedId)
                .setParameter("deletedAt", deletedAt).executeUpdate() == 1;
    }

    @Override
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<CommentSnapshot> findAfter(
            UUID feedId, Optional<CommentCursor> cursor, int limit, @Nullable UUID viewerId
    ) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        Objects.requireNonNull(cursor, "cursor는 필수입니다.");
        if (limit < 1 || limit > 51 || cursor.filter(value -> !feedId.equals(value.feedId())).isPresent()) {
            throw new IllegalArgumentException("댓글 조회 조건이 올바르지 않습니다.");
        }
        Query query = entityManager.createNativeQuery(
                LIST_QUERY + VISIBLE_FEED_BLOCK_CONDITION + VISIBLE_COMMENT_BLOCK_CONDITION
                        + WITHDRAWN_COMMENT_BLOCK_CONDITION
                        + (cursor.isPresent() ? AFTER_PREDICATE : "") + ORDER_QUERY
        ).setParameter("feedId", feedId).setParameter("viewerId", viewerId).setMaxResults(limit);
        cursor.ifPresent(value -> query.setParameter("afterCreatedAt", value.createdAt())
                .setParameter("afterId", value.id()));
        List<Object[]> rows = query.getResultList();
        return rows.stream().map(JpaCommentRepository::snapshot).toList();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    @SuppressWarnings("unchecked")
    public List<UUID> findPushParticipants(UUID feedId, UUID actorId, UUID feedAuthorId, int limit) {
        Objects.requireNonNull(feedId, "feedId는 필수입니다.");
        Objects.requireNonNull(actorId, "actorId는 필수입니다.");
        Objects.requireNonNull(feedAuthorId, "feedAuthorId는 필수입니다.");
        if (limit < 1) {
            throw new IllegalArgumentException("참여자 상한은 1 이상이어야 합니다.");
        }
        return entityManager.createNativeQuery(PUSH_PARTICIPANTS_QUERY, UUID.class)
                .setParameter("feedId", feedId).setParameter("actorId", actorId)
                .setParameter("feedAuthorId", feedAuthorId).setParameter("limit", limit)
                .getResultList();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void preserveBlockedVisibility(UUID authorId) {
        Objects.requireNonNull(authorId, "작성자 ID는 필수입니다.");
        entityManager.createNativeQuery("""
                INSERT INTO withdrawn_comment_hidden_viewers (comment_id, viewer_id)
                SELECT c.id, CASE WHEN b.blocker_id = :authorId THEN b.blocked_id ELSE b.blocker_id END
                FROM comments c
                JOIN user_blocks b ON b.blocker_id = :authorId OR b.blocked_id = :authorId
                WHERE c.author_id = :authorId AND c.deleted_at IS NULL
                ON CONFLICT DO NOTHING
                """).setParameter("authorId", authorId).executeUpdate();
    }

    private long count(String query, String parameter, UUID id) {
        return ((Number) entityManager.createNativeQuery(query).setParameter(parameter, id)
                .getSingleResult()).longValue();
    }

    private static CommentSnapshot snapshot(Object[] row) {
        return new CommentSnapshot((UUID) row[0], (UUID) row[1], (UUID) row[2], (String) row[3], instant(row[4]),
                (Boolean) row[5]);
    }

    private static Instant instant(Object value) {
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof OffsetDateTime dateTime) {
            return dateTime.toInstant();
        }
        if (value instanceof Timestamp timestamp) {
            return timestamp.toInstant();
        }
        throw new IllegalStateException("댓글 생성 시각의 DB 형식을 확인할 수 없습니다.");
    }
}
