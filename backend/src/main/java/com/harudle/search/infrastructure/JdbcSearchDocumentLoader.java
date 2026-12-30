package com.harudle.search.infrastructure;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public class JdbcSearchDocumentLoader {

    // 문서 표의 모든 줄을 색인한다. 숨김, 탈퇴 같은 공개 여부는 검색 결과를 DB로 다시 거를 때 판단한다.
    // 스토리보드에서는 그림에 찍힌 caption만 읽는다. 일기에서 나온 장면, 인물, 감정 칸은 색인하지 않는다.
    private static final String LOAD = """
            SELECT d.feed_id, g.title, d.vlm, d.embedding,
                   (SELECT json_agg(t.panel ->> 'caption' ORDER BY t.ord)
                    FROM jsonb_array_elements(g.storyboard -> 'panels') WITH ORDINALITY AS t(panel, ord)) AS captions
            FROM feed_search_documents d
            JOIN feeds f ON f.id = d.feed_id
            JOIN diary_generations g ON g.diary_id = f.diary_id
            """;

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public JdbcSearchDocumentLoader(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<SearchDocument> loadAll() {
        return jdbc.query(LOAD, (rs, row) -> toDocument(rs));
    }

    private SearchDocument toDocument(ResultSet rs) throws SQLException {
        JsonNode vlm = mapper.readTree(rs.getString("vlm"));
        VlmDescription description = new VlmDescription(strings(vlm.path("objects")), List.of(),
                strings(vlm.path("actions")), vlm.path("scene").asString(""), strings(vlm.path("mood")),
                strings(vlm.path("aliases")), strings(vlm.path("feelings")), strings(vlm.path("situations")));
        String captions = rs.getString("captions");
        List<String> captionList = captions == null ? List.<String>of() : strings(mapper.readTree(captions));
        String title = rs.getString("title");
        return new SearchDocument(rs.getObject("feed_id", UUID.class).toString(), title == null ? "" : title,
                captionList, description, floats(rs.getArray("embedding")));
    }

    private static List<String> strings(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false)
                .filter(node -> !node.isNull())
                .map(node -> node.asString(""))
                .toList();
    }

    private static float[] floats(Array array) throws SQLException {
        Object[] values = (Object[]) array.getArray();
        float[] vector = new float[values.length];
        for (int i = 0; i < values.length; i++) {
            vector[i] = ((Number) values[i]).floatValue();
        }
        return vector;
    }
}
