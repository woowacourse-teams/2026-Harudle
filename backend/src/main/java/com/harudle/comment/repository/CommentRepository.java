package com.harudle.comment.repository;

import com.harudle.comment.query.CommentCursor;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

public interface CommentRepository {

    /** 회원 삭제 전 같은 트랜잭션에서 차단 상대의 댓글 숨김을 보존한다. */
    void preserveBlockedVisibility(UUID authorId);

    boolean isActiveMember(UUID userId);

    boolean existsVisibleFeed(UUID feedId, @Nullable UUID viewerId);

    /** 최초 조회와 피드 잠금 후 재조회에 사용한다. 댓글을 먼저 잠그지 않는다. */
    Optional<CommentSnapshot> findActiveById(UUID commentId);

    CommentSnapshot create(UUID commentId, UUID feedId, UUID authorId, String content, Instant createdAt);

    boolean delete(UUID commentId, UUID feedId, Instant deletedAt);

    List<CommentSnapshot> findAfter(UUID feedId, Optional<CommentCursor> cursor, int limit, @Nullable UUID viewerId);

    /**
     * 새 댓글 알림을 받을 댓글 참여자를 최근 유효 댓글 기준으로 limit명까지 반환한다. 피드 작성자와 댓글 작성자는 뺀다.
     * 참여자는 삭제되지 않고 관리자 제한되지 않은 댓글을 1개 이상 가진 활성 회원이다. 이번 댓글 작성자(actorId) 또는
     * 피드 작성자와 어느 방향으로든 차단 관계인 회원은 뺀다. 참여자끼리의 차단과 계정 정지는 보지 않는다.
     * 순서는 참여자별 가장 최근 유효 댓글의 작성 시각 내림차순, 같으면 그 댓글 ID 내림차순이다.
     */
    List<UUID> findPushParticipants(UUID feedId, UUID actorId, UUID feedAuthorId, int limit);
}
