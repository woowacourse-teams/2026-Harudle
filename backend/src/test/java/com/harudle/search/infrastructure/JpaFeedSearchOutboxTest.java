package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.feed.service.FeedDeletionService;
import com.harudle.search.service.port.FeedSearchOutbox;
import com.harudle.support.ServiceIntegrationTestSupport;
import jakarta.persistence.EntityManager;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class JpaFeedSearchOutboxTest extends ServiceIntegrationTestSupport {

    @Autowired private EntityManager entityManager;
    @Autowired private TransactionTemplate transactions;
    @Autowired private FeedSearchOutbox outbox;
    @Autowired private FeedDeletionService deletion;

    private final UUID author = UUID.randomUUID();
    private final UUID diary = UUID.randomUUID();
    private final UUID feed = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        update("INSERT INTO users (id, name) VALUES (?, '작성자')", author);
        update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
    }

    @AfterEach
    void tearDown() {
        update("DELETE FROM users WHERE id = ?", author);
    }

    @Test
    @DisplayName("색인할 일과 뺄 일을 대기 상태로 기록한다")
    void enqueuesIndexAndDeleteAsPending() {
        transactions.executeWithoutResult(status -> {
            outbox.enqueueIndex(feed);
            outbox.enqueueDelete(feed);
        });

        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ? AND action = 'INDEX' "
                + "AND status = 'PENDING' AND attempt_count = 0", feed)).isEqualTo(1);
        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ? AND action = 'DELETE' "
                + "AND status = 'PENDING' AND attempt_count = 0", feed)).isEqualTo(1);
    }

    @Test
    @DisplayName("트랜잭션 밖에서는 기록하지 않는다")
    void requiresTransaction() {
        assertThatThrownBy(() -> outbox.enqueueIndex(feed)).isInstanceOf(IllegalTransactionStateException.class);
        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ?", feed)).isZero();
    }

    @Test
    @DisplayName("피드를 삭제하면 같은 트랜잭션에서 뺄 일을 기록한다")
    void enqueuesDeleteWhenFeedIsDeleted() {
        deletion.delete(author, feed);

        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ? AND action = 'DELETE'", feed))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("지운 피드를 가리켜도 같은 일기의 지우지 않은 피드에 색인할 일을 기록한다")
    void enqueuesIndexForLiveFeedsOfSameDiary() {
        UUID deletedSibling = UUID.randomUUID();
        update("INSERT INTO feeds (id, diary_id, category_id, deleted_at) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'), CURRENT_TIMESTAMP)", deletedSibling, diary);
        UUID otherDiary = UUID.randomUUID();
        UUID otherFeed = UUID.randomUUID();
        update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE - 1, '일기')",
                otherDiary, author);
        insertFeed(otherFeed, otherDiary);

        transactions.executeWithoutResult(status -> outbox.enqueueIndexForDiaryOf(deletedSibling));

        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ? AND action = 'INDEX' "
                + "AND status = 'PENDING'", feed)).isEqualTo(1);
        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ?", deletedSibling)).isZero();
        assertThat(number("SELECT count(*) FROM feed_search_outbox WHERE feed_id = ?", otherFeed)).isZero();
    }

    private void insertFeed(UUID feedId, UUID diaryId) {
        update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feedId, diaryId);
    }

    private void update(String sql, Object... values) {
        transactions.executeWithoutResult(status -> {
            var query = entityManager.createNativeQuery(sql);
            for (int i = 0; i < values.length; i++) {
                query.setParameter(i + 1, values[i]);
            }
            query.executeUpdate();
        });
    }

    private long number(String sql, Object... values) {
        return transactions.execute(status -> {
            var query = entityManager.createNativeQuery(sql);
            for (int i = 0; i < values.length; i++) {
                query.setParameter(i + 1, values[i]);
            }
            return ((Number) query.getSingleResult()).longValue();
        });
    }
}
