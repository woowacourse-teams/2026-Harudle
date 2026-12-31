CREATE TABLE daily_topics (
    id UUID NOT NULL,
    topic_date DATE NOT NULL,
    topic VARCHAR(100) NOT NULL,
    message VARCHAR(200) NOT NULL,
    source VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    dispatched_at TIMESTAMPTZ,

    CONSTRAINT pk_daily_topics PRIMARY KEY (id),
    CONSTRAINT uq_daily_topics_topic_date UNIQUE (topic_date),
    CONSTRAINT ck_daily_topics_topic CHECK (topic !~ '^[[:space:]]*$'),
    CONSTRAINT ck_daily_topics_message CHECK (message !~ '^[[:space:]]*$'),
    CONSTRAINT ck_daily_topics_source CHECK (source IN ('REGISTERED', 'FALLBACK'))
);

-- 추천 주제 작업의 event_id는 daily_topics.id다. 기존 행 검증은 V61로 분리해 강한 잠금 시간을 줄인다.
ALTER TABLE notification_outbox
    DROP CONSTRAINT ck_notification_outbox_target,
    ADD CONSTRAINT ck_notification_outbox_target CHECK (
        (event_type IN ('FEED_PUBLISHED', 'COMMENT_CREATED', 'LIKE_DIGEST')
            AND feed_id IS NOT NULL AND follow_actor_user_id IS NULL)
        OR (event_type = 'FOLLOW_CREATED' AND feed_id IS NULL
            AND follow_actor_user_id IS NOT NULL AND follow_actor_user_id <> recipient_user_id)
        OR (event_type = 'DAILY_TOPIC' AND feed_id IS NULL AND follow_actor_user_id IS NULL)
    ) NOT VALID;
