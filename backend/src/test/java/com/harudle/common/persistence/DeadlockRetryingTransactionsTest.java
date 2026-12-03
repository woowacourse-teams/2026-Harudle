package com.harudle.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.sql.SQLException;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class DeadlockRetryingTransactionsTest {

    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private final DeadlockRetryingTransactions transactions = new DeadlockRetryingTransactions(manager,
            new DeadlockRetryProperties(3, Duration.ZERO, Duration.ZERO));

    @AfterEach
    void clearTransactionFlag() {
        TransactionSynchronizationManager.setActualTransactionActive(false);
    }

    @Test
    @DisplayName("교착 상태로 중단되면 새 트랜잭션으로 처음부터 다시 실행하고 지정한 격리 수준을 쓴다")
    void retriesWholeTransactionOnDeadlock() {
        AtomicInteger attempts = new AtomicInteger();

        String result = transactions.execute(Isolation.READ_COMMITTED, () -> {
            if (attempts.incrementAndGet() < 3) {
                throw deadlock();
            }
            return "저장";
        });

        assertThat(result).isEqualTo("저장");
        assertThat(attempts).hasValue(3);
        ArgumentCaptor<TransactionDefinition> definitions = ArgumentCaptor.forClass(TransactionDefinition.class);
        verify(manager, times(3)).getTransaction(definitions.capture());
        assertThat(definitions.getAllValues()).allSatisfy(definition -> {
            assertThat(definition.getIsolationLevel()).isEqualTo(Isolation.READ_COMMITTED.value());
            assertThat(definition.getPropagationBehavior()).isEqualTo(TransactionDefinition.PROPAGATION_REQUIRED);
        });
        verify(manager, times(2)).rollback(any());
    }

    @Test
    @DisplayName("세 번 모두 교착 상태면 마지막 예외를 그대로 던진다")
    void throwsAfterThreeDeadlocks() {
        AtomicInteger attempts = new AtomicInteger();

        assertThatThrownBy(() -> transactions.run(Isolation.READ_COMMITTED, () -> {
            attempts.incrementAndGet();
            throw deadlock();
        })).isInstanceOf(CannotAcquireLockException.class);
        assertThat(attempts).hasValue(3);
    }

    @Test
    @DisplayName("잠금 대기 초과와 직렬화 실패, 일반 오류는 다시 실행하지 않는다")
    void doesNotRetryOtherFailures() {
        for (String state : new String[]{"55P03", "40001"}) {
            AtomicInteger attempts = new AtomicInteger();
            assertThatThrownBy(() -> transactions.run(Isolation.READ_COMMITTED, () -> {
                attempts.incrementAndGet();
                throw new CannotAcquireLockException("lock", new SQLException("lock", state));
            })).isInstanceOf(CannotAcquireLockException.class);
            assertThat(attempts).hasValue(1);
        }
        AtomicInteger attempts = new AtomicInteger();
        assertThatThrownBy(() -> transactions.run(Isolation.READ_COMMITTED, () -> {
            attempts.incrementAndGet();
            throw new IllegalStateException("실패");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(attempts).hasValue(1);
    }

    @Test
    @DisplayName("이미 트랜잭션 안이면 바깥 트랜잭션의 일부만 다시 실행하지 않도록 한 번만 실행한다")
    void runsOnceInsideExistingTransaction() {
        TransactionSynchronizationManager.setActualTransactionActive(true);
        AtomicInteger attempts = new AtomicInteger();

        assertThatThrownBy(() -> transactions.run(Isolation.READ_COMMITTED, () -> {
            attempts.incrementAndGet();
            throw deadlock();
        })).isInstanceOf(CannotAcquireLockException.class);
        assertThat(attempts).hasValue(1);
    }

    @Test
    @DisplayName("원인 사슬과 다음 SQL 예외에서 교착 상태 코드를 찾는다")
    void detectsDeadlockInCauseChain() {
        SQLException batch = new SQLException("batch", "23505");
        batch.setNextException(new SQLException("deadlock", "40P01"));

        assertThat(DeadlockRetryingTransactions.isDeadlock(new RuntimeException(batch))).isTrue();
        assertThat(DeadlockRetryingTransactions.isDeadlock(new RuntimeException(new SQLException("x", "23505"))))
                .isFalse();
    }

    @Test
    @DisplayName("재시도 횟수와 대기 범위는 기본 3회, 10~50ms이며 잘못된 값은 거절한다")
    void validatesProperties() {
        DeadlockRetryProperties defaults = DeadlockRetryProperties.defaults();
        assertThat(defaults.attempts()).isEqualTo(3);
        assertThat(defaults.backoffMin()).isEqualTo(Duration.ofMillis(10));
        assertThat(defaults.backoffMax()).isEqualTo(Duration.ofMillis(50));
        assertThatThrownBy(() -> new DeadlockRetryProperties(0, null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DeadlockRetryProperties(3, Duration.ofMillis(50), Duration.ofMillis(10)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static CannotAcquireLockException deadlock() {
        return new CannotAcquireLockException("deadlock", new SQLException("deadlock detected", "40P01"));
    }
}
