-- 기존 관계는 그대로 두고 이후 만들어지는 관계에만 이벤트 ID를 저장한다.
ALTER TABLE user_follows ADD COLUMN event_id UUID;

-- 제약은 새 쓰기에 적용하고 기존 작업 전체를 읽는 검증은 다음 마이그레이션으로 분리한다.
ALTER TABLE notification_outbox
    ADD COLUMN follow_actor_user_id UUID,
    ALTER COLUMN feed_id DROP NOT NULL,
    DROP CONSTRAINT ck_notification_outbox_event_type,
    ADD CONSTRAINT ck_notification_outbox_target CHECK (
        (event_type IN ('FEED_PUBLISHED', 'COMMENT_CREATED', 'LIKE_DIGEST')
            AND feed_id IS NOT NULL AND follow_actor_user_id IS NULL)
        OR (event_type = 'FOLLOW_CREATED' AND feed_id IS NULL
            AND follow_actor_user_id IS NOT NULL AND follow_actor_user_id <> recipient_user_id)
    ) NOT VALID,
    ADD CONSTRAINT fk_notification_outbox_follow_actor FOREIGN KEY (follow_actor_user_id)
        REFERENCES users (id) ON DELETE CASCADE NOT VALID;
