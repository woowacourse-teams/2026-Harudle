-- 탈퇴의 외래 키 정리와 같은 방향의 재팔로우 기록 조회에 사용한다.
CREATE INDEX CONCURRENTLY idx_notification_outbox_follow_actor
    ON notification_outbox (follow_actor_user_id, recipient_user_id, updated_at DESC)
    WHERE follow_actor_user_id IS NOT NULL;
