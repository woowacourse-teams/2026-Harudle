package com.harudle.generation.diary.service.port.dto;

import com.harudle.common.validation.TextValidator;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 스토리보드 생성에 전달하는 등록 캐릭터 후보의 접수 시점 스냅샷이다.
 *
 * <p>{@code ref}는 이번 요청에서만 쓰는 참조이며 DB 식별자를 외부에 보내지 않는다.
 * 스토리보드 LLM에는 이름, 관계와 별칭만 보내고 외형, 기본 의상과 머리는 서버가 응답 매핑 때 채운다.
 * {@code hair}는 화풍의 기본 참조 머리를 대신하는 머리 모양과 머리색이며, 없으면 참조 머리를 쓴다.
 */
public record CastCandidate(
        String ref,
        String name,
        String relation,
        List<String> aliases,
        String appearance,
        String defaultOutfit,
        String hair
) {

    public CastCandidate(
            String ref,
            String name,
            String relation,
            List<String> aliases,
            String appearance,
            String defaultOutfit
    ) {
        this(ref, name, relation, aliases, appearance, defaultOutfit, null);
    }

    private static final Pattern REF_PATTERN = Pattern.compile("c[1-9][0-9]?");
    private static final int MAX_NAME_LENGTH = 40;
    private static final int MAX_RELATION_LENGTH = 40;
    private static final int MAX_ALIAS_COUNT = 10;
    private static final int MAX_ALIAS_LENGTH = 40;
    private static final int MAX_APPEARANCE_LENGTH = 600;
    private static final int MAX_OUTFIT_LENGTH = 200;
    private static final int MAX_HAIR_LENGTH = 200;
    private static final String PROFILE_FIELD_FORBIDDEN = "<>|";
    private static final String ALIAS_FORBIDDEN = "<>|,";

    public CastCandidate {
        ref = TextValidator.normalizeRequired(ref, "캐릭터 후보 참조는 필수입니다.");
        if (!REF_PATTERN.matcher(ref).matches()) {
            throw new IllegalArgumentException("캐릭터 후보 참조는 c1부터 c99까지의 형식이어야 합니다.");
        }
        name = rejectCharacters(requiredLine(name, MAX_NAME_LENGTH, "캐릭터 이름은"),
                PROFILE_FIELD_FORBIDDEN, "캐릭터 이름에는");
        relation = rejectCharacters(requiredLine(relation, MAX_RELATION_LENGTH, "캐릭터 관계는"),
                PROFILE_FIELD_FORBIDDEN, "캐릭터 관계에는");
        aliases = normalizeAliases(aliases);
        appearance = requiredLine(appearance, MAX_APPEARANCE_LENGTH, "캐릭터 외형은");
        defaultOutfit = optionalLine(defaultOutfit, MAX_OUTFIT_LENGTH, "캐릭터 기본 의상은");
        hair = optionalLine(hair, MAX_HAIR_LENGTH, "캐릭터 머리는");
    }

    private static List<String> normalizeAliases(List<String> aliases) {
        if (aliases == null) {
            throw new IllegalArgumentException("캐릭터 별칭 목록은 필수입니다.");
        }
        if (aliases.size() > MAX_ALIAS_COUNT) {
            throw new IllegalArgumentException(
                    "캐릭터 별칭은 최대 %d개까지 지정할 수 있습니다.".formatted(MAX_ALIAS_COUNT)
            );
        }
        List<String> normalized = aliases.stream()
                .map(alias -> requiredLine(alias, MAX_ALIAS_LENGTH, "캐릭터 별칭은"))
                .map(alias -> rejectCharacters(alias, ALIAS_FORBIDDEN, "캐릭터 별칭에는"))
                .toList();
        if (normalized.stream().distinct().count() != normalized.size()) {
            throw new IllegalArgumentException("캐릭터 별칭은 중복될 수 없습니다.");
        }
        return normalized;
    }

    /** 스토리보드 요청의 {@code <cast_profiles>} 블록과 항목 구분자를 바꾸지 못하게 한다. */
    private static String rejectCharacters(String value, String forbidden, String subject) {
        if (value.chars().anyMatch(character -> forbidden.indexOf(character) >= 0)) {
            throw new IllegalArgumentException("%s %s 문자를 사용할 수 없습니다.".formatted(subject, forbidden));
        }
        return value;
    }

    private static String requiredLine(String value, int maxLength, String subject) {
        String normalized = TextValidator.normalizeRequired(value, "%s 필수입니다.".formatted(subject));
        return validateLine(normalized, maxLength, subject);
    }

    private static String optionalLine(String value, int maxLength, String subject) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return validateLine(value.strip(), maxLength, subject);
    }

    private static String validateLine(String value, int maxLength, String subject) {
        if (value.contains("\n") || value.contains("\r")) {
            throw new IllegalArgumentException("%s 한 줄이어야 합니다.".formatted(subject));
        }
        if (value.codePointCount(0, value.length()) > maxLength) {
            throw new IllegalArgumentException("%s %d자 이하여야 합니다.".formatted(subject, maxLength));
        }
        return value;
    }

    @Override
    public String toString() {
        return "CastCandidate[ref=" + ref + ", profile=<redacted>]";
    }
}
