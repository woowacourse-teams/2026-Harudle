package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.service.port.FeedSearchDocumentStore;
import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import java.sql.Array;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

public class JdbcFeedSearchDocumentStore implements FeedSearchDocumentStore {

    // 피드 목록(FeedListRepository.SELECT_ACTIVE)과 같은 공개 기준. 부하 테스트 계정 피드는 외부 AI 비용 때문에 색인하지 않는다.
    private static final String INDEXABLE = """
            SELECT g.image_object_key
            FROM feeds f
            JOIN diaries d ON d.id = f.diary_id
            JOIN diary_generations g ON g.diary_id = d.id
            JOIN users u ON u.id = d.user_id
            WHERE f.id = ?
              AND f.deleted_at IS NULL
              AND d.deleted_at IS NULL
              AND u.deleted_at IS NULL
              AND g.status = 'SUCCEEDED'
              AND g.image_object_key IS NOT NULL
              AND (u.primary_email IS NULL OR u.primary_email NOT LIKE '%.loadtest.invalid')
              AND NOT EXISTS (
                  SELECT 1 FROM feeds hf
                  JOIN moderation_states m ON m.target_type = 'FEED' AND m.target_id = hf.id AND m.restricted = true
                  WHERE hf.diary_id = d.id
              )
            """;
    private static final String UPSERT = """
            INSERT INTO feed_search_documents
                (feed_id, vlm, vlm_model, vlm_prompt_hash, embedding, embedding_model, embedding_text_version)
            VALUES (?, CAST(? AS jsonb), ?, ?, ?, ?, ?)
            ON CONFLICT (feed_id) DO UPDATE SET
                vlm = EXCLUDED.vlm, vlm_model = EXCLUDED.vlm_model, vlm_prompt_hash = EXCLUDED.vlm_prompt_hash,
                embedding = EXCLUDED.embedding, embedding_model = EXCLUDED.embedding_model,
                embedding_text_version = EXCLUDED.embedding_text_version, updated_at = CURRENT_TIMESTAMP
            """;
    private static final String DELETE = "DELETE FROM feed_search_documents WHERE feed_id = ?";

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public JdbcFeedSearchDocumentStore(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    @Override
    public Optional<String> findIndexableImageKey(UUID feedId) {
        return jdbc.queryForList(INDEXABLE, String.class, feedId).stream().findFirst();
    }

    @Override
    public void save(UUID feedId, DescribedImage described, EmbeddedText embedded, String embeddingTextVersion) {
        String vlmJson = mapper.writeValueAsString(toJson(described.description()));
        jdbc.execute((ConnectionCallback<Integer>) connection -> {
            Array vector = connection.createArrayOf("real", boxed(embedded.vector()));
            try (var statement = connection.prepareStatement(UPSERT)) {
                statement.setObject(1, feedId);
                statement.setString(2, vlmJson);
                statement.setString(3, described.model());
                statement.setString(4, described.promptHash());
                statement.setArray(5, vector);
                statement.setString(6, embedded.model());
                statement.setString(7, embeddingTextVersion);
                return statement.executeUpdate();
            } finally {
                vector.free();
            }
        });
    }

    @Override
    public void delete(UUID feedId) {
        jdbc.update(DELETE, feedId);
    }

    private static Map<String, Object> toJson(VlmDescription vlm) {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("objects", vlm.objects());
        json.put("actions", vlm.actions());
        json.put("scene", vlm.scene());
        json.put("aliases", vlm.aliases());
        json.put("feelings", vlm.feelings());
        json.put("situations", vlm.situations());
        json.put("mood", vlm.moods());
        return json;
    }

    private static Float[] boxed(float[] vector) {
        Float[] boxed = new Float[vector.length];
        for (int i = 0; i < vector.length; i++) {
            boxed[i] = vector[i];
        }
        return boxed;
    }
}
