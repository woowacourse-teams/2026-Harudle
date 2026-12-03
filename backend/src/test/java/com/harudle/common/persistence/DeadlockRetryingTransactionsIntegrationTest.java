package com.harudle.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.support.ServiceIntegrationTestSupport;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

/** 트랜잭션 밖에서 실제 PostgreSQL 교착 상태(40P01)를 일으켜 전체 재실행을 확인한다. */
@Testcontainers(disabledWithoutDocker = true)
class DeadlockRetryingTransactionsIntegrationTest extends ServiceIntegrationTestSupport {

    private static final String LOCK = "SELECT id FROM users WHERE id = ? FOR NO KEY UPDATE";

    @Autowired private DeadlockRetryingTransactions retrying;
    @Autowired private TransactionTemplate transactions;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PostgresTransactionLockTimeout lockTimeout;

    private final UUID first = UUID.randomUUID();
    private final UUID second = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '교착1'), (?, '교착2')", first, second);
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id IN (?, ?)", first, second);
    }

    @Test
    @DisplayName("교착 상태로 중단된 시도는 롤백되고 새 트랜잭션에서 한 번만 저장된다")
    void retriesAfterRealDeadlock() throws Exception {
        CountDownLatch retryingLocked = new CountDownLatch(1);
        CountDownLatch otherLocked = new CountDownLatch(1);
        AtomicInteger attempts = new AtomicInteger();
        try (var executor = Executors.newSingleThreadExecutor()) {
            var other = executor.submit(() -> transactions.executeWithoutResult(status -> {
                // 상대 트랜잭션은 교착 감지를 늦춰 재시도 대상 쪽이 중단되게 한다.
                jdbc.execute("SET LOCAL deadlock_timeout = '10s'");
                jdbc.queryForList(LOCK, UUID.class, second);
                otherLocked.countDown();
                await(retryingLocked);
                jdbc.queryForList(LOCK, UUID.class, first);
                jdbc.update("UPDATE users SET name = '상대' WHERE id = ?", second);
            }));

            retrying.run(Isolation.READ_COMMITTED, () -> {
                jdbc.execute("SET LOCAL deadlock_timeout = '50ms'");
                jdbc.update("UPDATE users SET name = '재시도' WHERE id = ?", first);
                if (attempts.incrementAndGet() == 1) {
                    retryingLocked.countDown();
                    await(otherLocked);
                }
                jdbc.queryForList(LOCK, UUID.class, second);
            });
            other.get(10, TimeUnit.SECONDS);
        }

        assertThat(attempts).hasValue(2);
        assertThat(jdbc.queryForObject("SELECT name FROM users WHERE id = ?", String.class, first)).isEqualTo("재시도");
        assertThat(jdbc.queryForObject("SELECT name FROM users WHERE id = ?", String.class, second)).isEqualTo("상대");
    }

    @Test
    @DisplayName("기본 잠금 대기 제한을 적용해도 DB 기본 교착 감지가 먼저 일어나 재시도된다")
    void retriesDeadlockUnderDefaultLockTimeout() throws Exception {
        assertThat(jdbc.queryForObject("SELECT current_setting('deadlock_timeout')", String.class)).isEqualTo("1s");
        CountDownLatch retryingLocked = new CountDownLatch(1);
        CountDownLatch otherLocked = new CountDownLatch(1);
        AtomicInteger attempts = new AtomicInteger();
        try (var executor = Executors.newSingleThreadExecutor()) {
            var other = executor.submit(() -> transactions.executeWithoutResult(status -> {
                jdbc.execute("SET LOCAL deadlock_timeout = '10s'");
                jdbc.queryForList(LOCK, UUID.class, second);
                otherLocked.countDown();
                await(retryingLocked);
                jdbc.queryForList(LOCK, UUID.class, first);
                jdbc.update("UPDATE users SET name = '상대' WHERE id = ?", second);
            }));

            // 운영 요청처럼 잠금 대기 제한만 적용하고 deadlock_timeout은 DB 기본값(1초)을 쓴다.
            retrying.run(Isolation.READ_COMMITTED, () -> {
                lockTimeout.apply();
                jdbc.update("UPDATE users SET name = '재시도' WHERE id = ?", first);
                if (attempts.incrementAndGet() == 1) {
                    retryingLocked.countDown();
                    await(otherLocked);
                }
                jdbc.queryForList(LOCK, UUID.class, second);
            });
            other.get(10, TimeUnit.SECONDS);
        }

        assertThat(attempts).hasValue(2);
        assertThat(jdbc.queryForObject("SELECT name FROM users WHERE id = ?", String.class, first)).isEqualTo("재시도");
        assertThat(jdbc.queryForObject("SELECT name FROM users WHERE id = ?", String.class, second)).isEqualTo("상대");
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("동시 트랜잭션 대기 시간 초과");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(exception);
        }
    }
}
