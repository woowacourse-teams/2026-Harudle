package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.search.domain.SearchDocument;
import com.harudle.support.ServiceIntegrationTestSupport;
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
class JdbcSearchDocumentLoaderTest extends ServiceIntegrationTestSupport {

    @Autowired private JdbcTemplate jdbc;
    private final UUID author = UUID.randomUUID();
    private final UUID feed = UUID.randomUUID();
    private Long promptId;

    @BeforeEach
    void setUp() {
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '작성자')", author);
        promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '스타일', 'references/loader.png') RETURNING id
                """, Long.class);
        UUID diary = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("""
                INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                                               status, image_object_key, title, storyboard)
                VALUES (?, ?, ?, ?, ?, 'SUCCEEDED', 'generated/a.webp', '비 오는 출근길', CAST(? AS jsonb))
                """, UUID.randomUUID(), diary, promptId, UUID.randomUUID(), "a".repeat(64), """
                {"title":"비 오는 출근길","panels":[
                  {"caption":"비가 온다","scene":"일기에서 나온 장면","emotion":"우울"},
                  {"caption":"우산을 폈다","scene":"다른 장면","emotion":"평온"}]}
                """);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        jdbc.update("""
                INSERT INTO feed_search_documents
                    (feed_id, vlm, vlm_model, vlm_prompt_hash, embedding, embedding_model, embedding_text_version)
                VALUES (?, CAST(? AS jsonb), 'gpt-6-luna', 'hash', ARRAY[0.5, -0.25]::real[], 'text-embedding-3-small', 'B')
                """, feed, """
                {"objects":["우산"],"actions":["걷기"],"scene":"비 오는 길을 걷는다.","aliases":[],
                 "feelings":["평온"],"situations":["출근 중"],"mood":["차분함"]}
                """);
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id = ?", author);
        jdbc.update("DELETE FROM generation_prompts WHERE id = ?", promptId);
    }

    @Test
    @DisplayName("문서 표의 설명과 벡터에 제목과 caption만 붙여 색인 재료를 만든다")
    void loadsDocumentWithTitleAndCaptionsOnly() {
        SearchDocument document = new JdbcSearchDocumentLoader(jdbc, JsonMapper.builder().build()).loadAll().stream()
                .filter(loaded -> loaded.feedId().equals(feed.toString()))
                .findFirst()
                .orElseThrow();

        assertThat(document.title()).isEqualTo("비 오는 출근길");
        assertThat(document.captions()).containsExactly("비가 온다", "우산을 폈다");
        assertThat(document.vlm().scene()).isEqualTo("비 오는 길을 걷는다.");
        assertThat(document.vlm().feelings()).containsExactly("평온");
        assertThat(document.embedding()).containsExactly(0.5f, -0.25f);
        assertThat(document.toString()).doesNotContain("일기에서 나온 장면");
    }
}
