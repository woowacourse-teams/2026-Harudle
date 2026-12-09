package com.harudle.event.santavillage.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** 조각의 부분별 색과 선택. 값은 문자열, 불리언, 유한한 숫자만 받는다. */
public record Look(@JsonValue Map<String, Object> values) {

    public static final int MAX_ENTRIES = 6;
    public static final int MAX_TEXT_LENGTH = 16;
    private static final Pattern KEY = Pattern.compile("[a-z]{1,12}");

    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    public Look {
        if (values == null || values.size() > MAX_ENTRIES) {
            throw new IllegalArgumentException("꾸밈 값은 " + MAX_ENTRIES + "개 이하여야 합니다.");
        }
        values.forEach(Look::requireEntry);
        values = Collections.unmodifiableMap(new LinkedHashMap<>(values));
    }

    public static Look empty() {
        return new Look(Map.of());
    }

    private static void requireEntry(String key, Object value) {
        if (key == null || !KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("꾸밈 키는 영문 소문자 1~12자여야 합니다.");
        }
        boolean allowed = switch (value) {
            case String text -> text.codePointCount(0, text.length()) <= MAX_TEXT_LENGTH;
            case Boolean ignored -> true;
            case Double number -> Double.isFinite(number);
            case Float number -> Float.isFinite(number);
            case Number ignored -> true;
            case null, default -> false;
        };
        if (!allowed) {
            throw new IllegalArgumentException("꾸밈 값은 16자 이하 문자열, 불리언 또는 숫자여야 합니다.");
        }
    }
}
