-- 댓글(COMMENT_CREATED)과 좋아요 묶음(LIKE_DIGEST) 푸시를 기존 아웃박스로 보낸다.
-- Flyway는 PostgreSQL 스크립트 전체를 한 트랜잭션으로 실행한다. 첫 ALTER TABLE이 얻은
-- notification_outbox의 ACCESS EXCLUSIVE 잠금은 CHECK 검사, 미발송 행 UPDATE, CREATE INDEX를 지나
-- 커밋할 때까지 유지된다. 그동안 워커의 점유와 새 피드 예약도 기다린다.
-- 잠금 대기 5초, 개별 SQL 60초 제한(application.yml의 Flyway 초기 SQL)은 이 전제 아래에서
-- 배포 전 행 수로 판단한다(deploy/README.md의 V47 배포 전 확인). 행 수가 판단값을 넘으면
-- CHECK 교체와 인덱스를 별도 마이그레이션으로 나눈다(인덱스는 트랜잭션 밖의 CONCURRENTLY).

-- 1. 이벤트 종류를 넓힌다. 같은 트랜잭션 안이라 NOT VALID와 VALIDATE로 나눠도 잠금이 가벼워지지 않으므로
--    한 번에 추가한다. 추가하면서 기존 행 전체를 한 번 읽는다. 기존 행은 모두 FEED_PUBLISHED라 실패하지 않는다.
ALTER TABLE notification_outbox DROP CONSTRAINT ck_notification_outbox_event_type;
ALTER TABLE notification_outbox ADD CONSTRAINT ck_notification_outbox_event_type
    CHECK (event_type IN ('FEED_PUBLISHED', 'COMMENT_CREATED', 'LIKE_DIGEST'));

-- 2. 재시도 기한과 점유 조건의 기준 시각. 새 코드는 항상 값을 명시한다.
--    기본값은 이전 배포본으로 되돌렸을 때 이 컬럼을 모르는 기존 INSERT가 실패하지 않게 하려는 것이다.
--    CURRENT_TIMESTAMP는 변하지 않는 기본값이라 PostgreSQL이 기존 행을 다시 쓰지 않고 바로 추가한다.
ALTER TABLE notification_outbox
    ADD COLUMN deadline_base_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 3. 기한을 읽는 것은 아직 보내지 않은 작업뿐이다. SENT, CANCELLED, FAILED는 다시 점유되지 않으므로
--    미발송 작업만 기존 기준(피드 게시 시각)으로 맞춰 전체 행 재작성을 피한다.
--    아래 인덱스는 트랜잭션 안의 일반 CREATE INDEX라 전체 행을 읽는다.
UPDATE notification_outbox o
SET deadline_base_at = f.published_at
FROM feeds f
WHERE f.id = o.feed_id AND o.status IN ('PENDING', 'PROCESSING');

CREATE INDEX idx_notification_outbox_deadline_unsent
    ON notification_outbox (deadline_base_at, id)
    WHERE status IN ('PENDING', 'PROCESSING');

-- 4. 피드 작성자별 좋아요 푸시 묶음. 피드마다 OPEN 묶음은 하나뿐이다.
--    닫힌 묶음(SENT, SKIPPED)은 이번 범위에서 정리하지 않는다.
CREATE TABLE like_push_digests (
    id UUID NOT NULL,
    recipient_user_id UUID NOT NULL,
    feed_id UUID NOT NULL,
    window_started_at TIMESTAMPTZ NOT NULL,
    scheduled_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    like_count INTEGER,
    latest_actor_user_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMPTZ,

    CONSTRAINT pk_like_push_digests PRIMARY KEY (id),
    CONSTRAINT fk_like_push_digests_recipient
        FOREIGN KEY (recipient_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_like_push_digests_feed
        FOREIGN KEY (feed_id) REFERENCES feeds (id) ON DELETE CASCADE,
    CONSTRAINT fk_like_push_digests_latest_actor
        FOREIGN KEY (latest_actor_user_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT ck_like_push_digests_status CHECK (status IN ('OPEN', 'SENT', 'SKIPPED')),
    CONSTRAINT ck_like_push_digests_window CHECK (scheduled_at > window_started_at),
    -- SENT의 latest_actor_user_id는 고정 뒤 행동자 탈퇴로 NULL이 될 수 있다.
    CONSTRAINT ck_like_push_digests_state CHECK (
        (status = 'OPEN' AND like_count IS NULL AND latest_actor_user_id IS NULL AND closed_at IS NULL)
        OR (status = 'SENT' AND like_count >= 1 AND closed_at IS NOT NULL)
        OR (status = 'SKIPPED' AND like_count IS NULL AND latest_actor_user_id IS NULL AND closed_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX uq_like_push_digests_open
    ON like_push_digests (recipient_user_id, feed_id)
    WHERE status = 'OPEN';
CREATE INDEX idx_like_push_digests_recipient ON like_push_digests (recipient_user_id);
CREATE INDEX idx_like_push_digests_feed ON like_push_digests (feed_id);
CREATE INDEX idx_like_push_digests_latest_actor ON like_push_digests (latest_actor_user_id);
