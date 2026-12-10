package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LookTest {

    @Test
    @DisplayName("문자열, 불리언, 숫자 값을 입력 순서대로 받는다")
    void keepsAllowedValuesInOrder() {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("main", "#a8703f");
        values.put("scarf", true);
        values.put("hat", 2);
        values.put("glow", 0.5);

        assertThat(new Look(values).values()).containsExactly(
                Map.entry("main", "#a8703f"), Map.entry("scarf", true), Map.entry("hat", 2), Map.entry("glow", 0.5));
    }

    @Test
    @DisplayName("값이 7개 이상이면 거절한다")
    void rejectsTooManyEntries() {
        Map<String, Object> values = new HashMap<>();
        for (String key : List.of("a", "b", "c", "d", "e", "f", "g")) {
            values.put(key, true);
        }

        assertThatThrownBy(() -> new Look(values)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("영문 소문자 1~12자가 아닌 키를 거절한다")
    void rejectsInvalidKeys() {
        for (String key : List.of("", "Main", "main1", "abcdefghijklm", "꾸밈")) {
            assertThatThrownBy(() -> new Look(Map.of(key, true)))
                    .as(key)
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    @DisplayName("16자를 넘는 문자열, 무한한 숫자, 중첩 값과 null 값을 거절한다")
    void rejectsUnsupportedValues() {
        Map<String, Object> nullValue = new HashMap<>();
        nullValue.put("main", null);

        assertThat(new Look(Map.of("main", "가".repeat(16))).values()).hasSize(1);
        for (Object value : List.of("가".repeat(17), Double.NaN, Double.POSITIVE_INFINITY, Map.of("x", 1), List.of(1))) {
            assertThatThrownBy(() -> new Look(Map.of("main", value)))
                    .as(String.valueOf(value))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> new Look(nullValue)).isInstanceOf(IllegalArgumentException.class);
    }
}
