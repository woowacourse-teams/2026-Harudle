package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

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

    @ParameterizedTest
    @ValueSource(strings = {"title=-1", "title=NaN", "title=Infinity", "title=-0.5"})
    @DisplayName("음수이거나 유한하지 않은 무게면 예외가 난다")
    void rejectsNegativeOrNonFiniteWeight(String spec) {
        assertThatThrownBy(() -> IndexField.parseWeights(spec))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("title");
    }

    @Test
    @DisplayName("무게 0은 그 칸을 점수에 더하지 않는 값으로 받는다")
    void acceptsZeroWeight() {
        assertThat(IndexField.parseWeights("title=0,caption=1"))
                .isEqualTo(Map.of(IndexField.TITLE, 0f, IndexField.CAPTION, 1f));
    }

    @ParameterizedTest
    @ValueSource(strings = {"title", "title=1=2", "title=1,caption"})
    @DisplayName("이름=값 형식이 아니면 예외가 난다")
    void rejectsMalformedPair(String spec) {
        assertThatThrownBy(() -> IndexField.parseWeights(spec))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("name=value");
    }
}
