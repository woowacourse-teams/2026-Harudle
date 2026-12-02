-- 끝난 푸시 작업과 닫힌 좋아요 묶음을 오래된 순서로 찾아 나눠 지우기 위한 부분 인덱스다.
-- Flyway가 한 트랜잭션으로 실행하므로 CREATE INDEX 동안 두 표의 쓰기가 기다린다.
-- 배포 전 deploy/README.md의 'V48 배포 전 확인'으로 행 수를 확인한다.
CREATE INDEX idx_notification_outbox_finished_updated
    ON notification_outbox (updated_at, id)
    WHERE status IN ('SENT', 'CANCELLED', 'FAILED');

CREATE INDEX idx_like_push_digests_closed
    ON like_push_digests (closed_at, id)
    WHERE status IN ('SENT', 'SKIPPED');
