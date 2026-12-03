package com.harudle.common.persistence;

import java.sql.SQLException;
import java.util.Objects;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL이 교착 상태(40P01)로 중단시킨 트랜잭션을 새 트랜잭션으로 처음부터 다시 실행한다.
 * 실패한 시도는 모두 롤백되었으므로 저장이 중복되지 않는다. 잠금 대기 초과(55P03)와
 * 직렬화 실패(40001)는 다시 실행하지 않는다. 이미 트랜잭션 안에서 부르면 바깥 트랜잭션의 일부만
 * 다시 실행하게 되므로 재시도 없이 한 번만 실행한다.
 */
@Component
@EnableConfigurationProperties(DeadlockRetryProperties.class)
public class DeadlockRetryingTransactions {

    static final String DEADLOCK_DETECTED = "40P01";
    private static final Logger log = LoggerFactory.getLogger(DeadlockRetryingTransactions.class);

    private final PlatformTransactionManager transactionManager;
    private final DeadlockRetryProperties properties;

    public DeadlockRetryingTransactions(PlatformTransactionManager transactionManager,
                                        DeadlockRetryProperties properties) {
        this.transactionManager = Objects.requireNonNull(transactionManager);
        this.properties = Objects.requireNonNull(properties);
    }

    public <T> T execute(Isolation isolation, Supplier<T> work) {
        Objects.requireNonNull(isolation, "isolation은 필수입니다.");
        Objects.requireNonNull(work, "work는 필수입니다.");
        TransactionTemplate template = template(isolation);
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            return template.execute(status -> work.get());
        }
        for (int attempt = 1; ; attempt++) {
            try {
                return template.execute(status -> work.get());
            } catch (RuntimeException exception) {
                if (attempt >= properties.attempts() || !isDeadlock(exception)) {
                    throw exception;
                }
                log.warn("교착 상태로 트랜잭션이 중단되어 다시 실행합니다. attempt={}", attempt);
                pause();
            }
        }
    }

    public void run(Isolation isolation, Runnable work) {
        Objects.requireNonNull(work, "work는 필수입니다.");
        execute(isolation, () -> {
            work.run();
            return null;
        });
    }

    static boolean isDeadlock(Throwable exception) {
        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql) {
                for (SQLException next = sql; next != null; next = next.getNextException()) {
                    if (DEADLOCK_DETECTED.equals(next.getSQLState())) {
                        return true;
                    }
                }
            }
            if (cause.getCause() == cause) {
                return false;
            }
        }
        return false;
    }

    private TransactionTemplate template(Isolation isolation) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
        template.setIsolationLevel(isolation.value());
        return template;
    }

    private void pause() {
        long min = properties.backoffMin().toMillis();
        long max = properties.backoffMax().toMillis();
        long delay = max <= min ? min : ThreadLocalRandom.current().nextLong(min, max + 1);
        if (delay <= 0) {
            return;
        }
        try {
            Thread.sleep(delay);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("교착 상태 재시도 대기 중 중단되었습니다.", exception);
        }
    }
}
