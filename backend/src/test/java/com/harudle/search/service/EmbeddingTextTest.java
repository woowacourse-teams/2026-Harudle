package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class EmbeddingTextTest {

    @Test
    @DisplayName("search-lab의 글 B 규칙과 글자까지 같은 글을 만든다")
    void matchesSearchLabTextB() {
        // 기대값은 search-lab scripts/embed_v1.py text_of(row, TEXT_B)에 같은 입력을 넣어 얻었다. 빈 다른 말 칸은 빠진다.
        VlmDescription vlm = new VlmDescription(List.of("공", "강아지", "벤치"), List.of(), List.of("공 던지기"),
                "주인공이 공원에서 강아지와 공놀이를 한다.", List.of("활기참"), List.of(), List.of("즐거움", "뿌듯함"),
                List.of("주말 산책 중"));

        assertThat(EmbeddingText.of(vlm))
                .isEqualTo("주인공이 공원에서 강아지와 공놀이를 한다. / 공, 강아지, 벤치 / 공 던지기 / 활기참 / 즐거움, 뿌듯함 / 주말 산책 중");
    }
}
