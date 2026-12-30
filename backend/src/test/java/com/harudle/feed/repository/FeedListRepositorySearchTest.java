package com.harudle.feed.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.support.ServiceIntegrationTestSupport;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class FeedListRepositorySearchTest extends ServiceIntegrationTestSupport {

    @Autowired private FeedListRepository repository;
    @Autowired private JdbcTemplate jdbc;
    private final UUID author = UUID.randomUUID();
    private final UUID viewer = UUID.randomUUID();
    private final UUID blockedAuthor = UUID.randomUUID();
    private Long promptId;

    @BeforeEach
    void setUp() {
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자'), (?, '보는 사람'), (?, '차단된 작성자')",
                author, viewer, blockedAuthor);
        jdbc.update("INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (gen_random_uuid(), ?, ?)",
                viewer, blockedAuthor);
        promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '스타일', 'references/search-list.png') RETURNING id
                """, Long.class);
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id IN (?, ?, ?)", author, viewer, blockedAuthor);
        jdbc.update("DELETE FROM generation_prompts WHERE id = ?", promptId);
    }

    @Test
    @DisplayName("검색 결과 ID 중 삭제된 피드와 차단한 작성자의 피드는 빼고 돌려준다")
    void findsOnlyVisibleFeeds() {
        UUID visible = feed(author);
        UUID deleted = feed(author);
        jdbc.update("UPDATE feeds SET deleted_at = now() WHERE id = ?", deleted);
        UUID blocked = feed(blockedAuthor);

        List<FeedSnapshot> found = repository.findVisibleByIds(List.of(visible, deleted, blocked), viewer);

        assertThat(found).extracting(FeedSnapshot::id).containsExactly(visible);
    }

    private UUID feed(UUID owner) {
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, owner);
        jdbc.update("""
                INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                                               status, image_object_key)
                VALUES (?, ?, ?, ?, ?, 'SUCCEEDED', ?)
                """, UUID.randomUUID(), diary, promptId, UUID.randomUUID(), "a".repeat(64),
                "generated/search-" + feed + ".webp");
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        return feed;
    }
}
