package com.harudle.feed.presentation;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.harudle.feed.service.dto.FeedPageResult;
import com.harudle.search.service.FeedSearchService;
import com.harudle.search.service.exception.SearchUnavailableException;
import com.harudle.support.MockMvcIntegrationTest;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@MockMvcIntegrationTest
@TestPropertySource(properties = "harudle.search.api.enabled=true")
class FeedSearchControllerTest {

    @Autowired private MockMvc mockMvc;
    @MockitoBean private FeedSearchService searchService;

    @Test
    @DisplayName("로그인 없이 검색하면 피드 목록과 같은 모양으로 다음 페이지 없이 돌려준다")
    void searchesWithoutLogin() throws Exception {
        when(searchService.search(eq(null), eq("우산"), eq(20))).thenReturn(new FeedPageResult(List.of(), null, false));

        mockMvc.perform(get("/api/v1/feeds/search").param("q", "우산"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isArray())
                .andExpect(jsonPath("$.hasNext").value(false));
    }

    @Test
    @DisplayName("빈 질의나 50자를 넘는 질의는 400으로 거절한다")
    void rejectsInvalidQuery() throws Exception {
        mockMvc.perform(get("/api/v1/feeds/search").param("q", " ")).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/feeds/search").param("q", "가".repeat(51))).andExpect(status().isBadRequest());
        verifyNoInteractions(searchService);
    }

    @Test
    @DisplayName("색인을 만드는 중이면 503으로 답한다")
    void returnsServiceUnavailableWhileIndexing() throws Exception {
        when(searchService.search(any(), any(), anyInt())).thenThrow(new SearchUnavailableException());

        mockMvc.perform(get("/api/v1/feeds/search").param("q", "우산"))
                .andExpect(status().isServiceUnavailable());
    }
}
