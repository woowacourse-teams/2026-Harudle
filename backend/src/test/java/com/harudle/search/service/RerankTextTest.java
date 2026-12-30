package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.search.domain.SearchDocument;
import com.harudle.search.domain.SearchDocument.VlmDescription;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class RerankTextTest {

    @Test
    @DisplayName("search-lab 재정렬에 넣은 만화 글과 글자까지 같은 글을 만든다")
    void matchesSearchLabDocText() {
        // 기대값은 search-lab scripts/rerank.py doc_text에 같은 입력을 넣어 얻었다.
        VlmDescription vlm = new VlmDescription(List.of("책상"), List.of(), List.of("일하기"), "주인공이 사무실에서 일한다.",
                List.of("피곤함"), List.of(), List.of("지침", "답답함"), List.of("야근 중"));
        SearchDocument document = new SearchDocument("f1", "월요일", List.of("출근길", "회의", "야근", "퇴근"), vlm);

        assertThat(RerankText.of(document)).isEqualTo(
                "제목: 월요일\n대사:\n  1컷: 출근길\n  2컷: 회의\n  3컷: 야근\n  4컷: 퇴근\n장면: 주인공이 사무실에서 일한다.\n마음: 지침, 답답함\n처지: 야근 중");
    }
}
