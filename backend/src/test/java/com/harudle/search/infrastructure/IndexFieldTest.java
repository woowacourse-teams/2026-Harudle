package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class IndexFieldTest {

    @Test
    @DisplayName("칸 무게 글을 칸과 무게로 읽는다")
    void parsesWeights() {
        assertThat(IndexField.parseWeights("title=1, caption=0.5,vlm_feelings=2"))
                .isEqualTo(Map.of(IndexField.TITLE, 1f, IndexField.CAPTION, 0.5f, IndexField.VLM_FEELINGS, 2f));
    }

    @Test
    @DisplayName("모르는 칸 이름이면 예외가 난다")
    void rejectsUnknownField() {
        assertThatThrownBy(() -> IndexField.parseWeights("unknown=1")).isInstanceOf(IllegalArgumentException.class);
    }
}
