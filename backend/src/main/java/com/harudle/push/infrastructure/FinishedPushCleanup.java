package com.harudle.push.infrastructure;

import com.harudle.common.persistence.DeadlockRetryingTransactions;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Isolation;

/** 끝난 푸시 작업과 닫힌 좋아요 묶음을 기준 시각 이전 것부터 나눠 지운다. 배치마다 짧은 트랜잭션을 쓴다. */
@Component
public class FinishedPushCleanup {

    static final int BATCH_SIZE = 1_000;

    // 끝난 작업은 워커와 취소 경로가 다시 잠그지 않는다. 혹시 잠긴 행은 건너뛰고 다음 실행에 지운다.
    private static final String DELETE_FINISHED_JOBS = """
            DELETE FROM notification_outbox WHERE id IN (
                SELECT id FROM notification_outbox
                WHERE status IN ('SENT', 'CANCELLED', 'FAILED') AND updated_at <= ?
                ORDER BY updated_at, id
                LIMIT ?
                FOR UPDATE SKIP LOCKED
            )
            """;
    // SENT 묶음은 남은 기기 작업이 발송할 때 고정 개수를 읽으므로, 보내지 않은 작업이 없는 묶음만 지운다.
    private static final String DELETE_CLOSED_DIGESTS = """
            DELETE FROM like_push_digests WHERE id IN (
                SELECT g.id FROM like_push_digests g
                WHERE g.status IN ('SENT', 'SKIPPED') AND g.closed_at <= ?
                  AND NOT EXISTS (SELECT 1 FROM notification_outbox o
                      WHERE o.event_id = g.id AND o.event_type = 'LIKE_DIGEST'
                        AND o.status IN ('PENDING', 'PROCESSING'))
                ORDER BY g.closed_at, g.id
                LIMIT ?
                FOR UPDATE SKIP LOCKED
            )
            """;

    private final JdbcTemplate jdbc;
    private final DeadlockRetryingTransactions transactions;

    public FinishedPushCleanup(JdbcTemplate jdbc, DeadlockRetryingTransactions transactions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    public Result deleteFinishedBefore(Instant cutoff) {
        Objects.requireNonNull(cutoff, "cutoff는 필수입니다.");
        Timestamp at = Timestamp.from(cutoff);
        int jobs = deleteInBatches(DELETE_FINISHED_JOBS, at);
        int digests = deleteInBatches(DELETE_CLOSED_DIGESTS, at);
        return new Result(jobs, digests);
    }

    private int deleteInBatches(String sql, Timestamp cutoff) {
        int total = 0;
        int deleted;
        do {
            deleted = transactions.execute(Isolation.READ_COMMITTED, () -> jdbc.update(sql, cutoff, BATCH_SIZE));
            total += deleted;
        } while (deleted == BATCH_SIZE);
        return total;
    }

    public record Result(int deletedJobs, int deletedDigests) {
    }
}
