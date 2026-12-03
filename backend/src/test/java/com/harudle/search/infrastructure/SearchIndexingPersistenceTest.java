package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.infrastructure.JdbcFeedSearchQueue.Job;
import com.harudle.search.service.FeedSearchIndexer.Action;
import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import com.harudle.support.ServiceIntegrationTestSupport;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.json.JsonMapper;

@Testcontainers(disabledWithoutDocker = true)
class SearchIndexingPersistenceTest extends ServiceIntegrationTestSupport {

    private static final Duration LOCK = Duration.ofMinutes(10);
    // 공유 DB에는 다른 테스트가 게시하며 남긴 아웃박스 줄이 있을 수 있다. 이 테스트의 줄만 꺼내도록 아주 이른 시각을 쓴다.
    private static final Instant BASE = Instant.parse("2000-01-01T00:00:01Z");

    @Autowired private JdbcTemplate jdbc;
    private JdbcFeedSearchQueue queue;
    private JdbcFeedSearchDocumentStore store;

    private final UUID author = UUID.randomUUID();
    private final UUID loadTester = UUID.randomUUID();
    private Long promptId;

    @BeforeEach
    void setUp() {
        queue = new JdbcFeedSearchQueue(jdbc, LOCK);
        store = new JdbcFeedSearchDocumentStore(jdbc, JsonMapper.builder().build());
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자')", author);
        jdbc.update("INSERT INTO users (id, name, primary_email) VALUES (?, '부하', 'a@x.loadtest.invalid')", loadTester);
        promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '스타일', 'references/search.png') RETURNING id
                """, Long.class);
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id IN (?, ?)", author, loadTester);
        jdbc.update("DELETE FROM generation_prompts WHERE id = ?", promptId);
    }

    @Test
    @DisplayName("대기 중인 일을 잠그고 꺼내며, 잠긴 동안에는 다시 꺼내지 않는다")
    void claimsPendingJobOnce() {
        UUID feed = publishedFeed(author, "generated/a.webp");
        enqueue(feed, "INDEX");
        Instant now = BASE;

        Optional<Job> first = queue.claim(now);
        Optional<Job> second = queue.claim(now);

        assertThat(first).hasValueSatisfying(job -> {
            assertThat(job.feedId()).isEqualTo(feed);
            assertThat(job.action()).isEqualTo(Action.INDEX);
            assertThat(job.attemptCount()).isEqualTo(1);
        });
        assertThat(second).isEmpty();
    }

    @Test
    @DisplayName("잠금 시간이 지난 처리 중인 일은 다시 꺼낸다")
    void reclaimsExpiredLock() {
        UUID feed = publishedFeed(author, "generated/a.webp");
        enqueue(feed, "INDEX");
        Instant now = BASE;
        queue.claim(now);

        Optional<Job> reclaimed = queue.claim(now.plus(LOCK).plusSeconds(1));

        assertThat(reclaimed).hasValueSatisfying(job -> assertThat(job.attemptCount()).isEqualTo(2));
    }

    @Test
    @DisplayName("다시 하기로 되돌린 일은 정한 시각 전에는 꺼내지 않고, 완료와 실패는 상태를 남긴다")
    void retryDoneAndFail() {
        UUID feed = publishedFeed(author, "generated/a.webp");
        enqueue(feed, "INDEX");
        Instant now = BASE;
        Job job = queue.claim(now).orElseThrow();

        assertThat(queue.retry(job, now.plus(Duration.ofMinutes(1)), "openai_http_429", now)).isTrue();
        assertThat(queue.claim(now)).isEmpty();
        Job again = queue.claim(now.plus(Duration.ofMinutes(2))).orElseThrow();
        assertThat(queue.fail(again, "openai_http_500", now)).isTrue();

        assertThat(jdbc.queryForObject("SELECT status FROM feed_search_outbox WHERE feed_id = ?", String.class, feed))
                .isEqualTo("FAILED");
        assertThat(jdbc.queryForObject("SELECT last_error_code FROM feed_search_outbox WHERE feed_id = ?",
                String.class, feed)).isEqualTo("openai_http_500");
    }

    @Test
    @DisplayName("공개 피드만 색인 대상이며 삭제된 피드와 부하 테스트 계정 피드는 제외한다")
    void findsOnlyIndexableFeeds() {
        UUID visible = publishedFeed(author, "generated/a.webp");
        UUID deleted = publishedFeed(author, "generated/b.webp");
        jdbc.update("UPDATE feeds SET deleted_at = now() WHERE id = ?", deleted);
        UUID loadTest = publishedFeed(loadTester, "generated/c.webp");

        assertThat(store.findIndexableImageKey(visible)).contains("generated/a.webp");
        assertThat(store.findIndexableImageKey(deleted)).isEmpty();
        assertThat(store.findIndexableImageKey(loadTest)).isEmpty();
    }

    @Test
    @DisplayName("VLM 설명과 벡터를 한 줄로 저장하고, 다시 저장하면 바꾸며, 지울 수 있다")
    void savesUpdatesAndDeletesDocument() {
        UUID feed = publishedFeed(author, "generated/a.webp");
        VlmDescription vlm = new VlmDescription(List.of("우산"), List.of(), List.of("걷기"), "비 오는 길",
                List.of("차분함"), List.of(), List.of("평온"), List.of("출근 중"));

        store.save(feed, new DescribedImage(vlm, "gpt-6-luna", "hash1"),
                new EmbeddedText(new float[] {0.5f, -0.25f}, "text-embedding-3-small"), "B");
        store.save(feed, new DescribedImage(vlm, "gpt-6-luna", "hash2"),
                new EmbeddedText(new float[] {1f, 2f, 3f}, "text-embedding-3-small"), "B");

        assertThat(jdbc.queryForObject("SELECT vlm_prompt_hash FROM feed_search_documents WHERE feed_id = ?",
                String.class, feed)).isEqualTo("hash2");
        assertThat(jdbc.queryForObject("SELECT array_length(embedding, 1) FROM feed_search_documents WHERE feed_id = ?",
                Integer.class, feed)).isEqualTo(3);
        assertThat(jdbc.queryForObject("SELECT vlm ->> 'scene' FROM feed_search_documents WHERE feed_id = ?",
                String.class, feed)).isEqualTo("비 오는 길");

        store.delete(feed);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM feed_search_documents WHERE feed_id = ?",
                Integer.class, feed)).isZero();
    }

    private UUID publishedFeed(UUID owner, String imageKey) {
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, owner);
        jdbc.update("""
                INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                                               status, image_object_key)
                VALUES (?, ?, ?, ?, ?, 'SUCCEEDED', ?)
                """, UUID.randomUUID(), diary, promptId, UUID.randomUUID(), "a".repeat(64), imageKey);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        return feed;
    }

    private void enqueue(UUID feed, String action) {
        jdbc.update("INSERT INTO feed_search_outbox (id, feed_id, action, available_at) "
                + "VALUES (gen_random_uuid(), ?, ?, TIMESTAMPTZ '2000-01-01 00:00:00+00')", feed, action);
    }
}
