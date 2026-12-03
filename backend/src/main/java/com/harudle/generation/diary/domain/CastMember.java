package com.harudle.generation.diary.domain;

import com.harudle.common.validation.TextValidator;
import java.util.regex.Pattern;

/**
 * 한 스토리보드에 등장하는 인물이다.
 *
 * <p>{@code profileRef}가 있으면 사용자가 등록한 캐릭터이며, 외형 문장은 접수 시점의 프로필 스냅샷에서 온다.
 * 없으면 일기에만 등장한 인물이며 {@code appearance}는 일기에 근거한 설명이다.
 * 모든 문자열은 이미지 프롬프트의 구조를 바꾸지 않도록 한 줄이어야 한다.
 *
 * <p>{@code hair}는 등록 캐릭터의 머리 모양과 머리색이다. 화풍의 기본 참조 머리를 대신하므로
 * 이미지 프롬프트에서 다른 외형과 분리해 적는다. 미등록 인물은 항상 참조 머리를 쓰므로 지정할 수 없다.
 */
public record CastMember(
        String id,
        String name,
        String profileRef,
        String appearance,
        String defaultOutfit,
        String outfitToday,
        String hair
) {

    static final Pattern ID_PATTERN = Pattern.compile("p[1-9][0-9]?");
    static final Pattern PROFILE_REF_PATTERN = Pattern.compile("c[1-9][0-9]?");
    static final int MAX_NAME_LENGTH = 40;
    static final int MAX_APPEARANCE_LENGTH = 600;
    static final int MAX_OUTFIT_LENGTH = 200;
    static final int MAX_HAIR_LENGTH = 200;

    public CastMember {
        id = normalizeId(id);
        name = normalizeText(
                TextValidator.normalizeRequired(name, "등장인물 이름은 필수입니다."),
                MAX_NAME_LENGTH,
                "등장인물 이름"
        );
        profileRef = normalizeProfileRef(profileRef);
        appearance = normalizeOptional(appearance, MAX_APPEARANCE_LENGTH, "등장인물 외형");
        defaultOutfit = normalizeOptional(defaultOutfit, MAX_OUTFIT_LENGTH, "등장인물 기본 의상");
        outfitToday = normalizeOptional(outfitToday, MAX_OUTFIT_LENGTH, "등장인물의 오늘 의상");
        hair = normalizeOptional(hair, MAX_HAIR_LENGTH, "등장인물 머리");
        validateProfileFields(profileRef, appearance, defaultOutfit);
        if (profileRef == null && hair != null) {
            throw new IllegalArgumentException("머리는 등록된 캐릭터에만 지정할 수 있습니다.");
        }
    }

    public CastMember(
            String id,
            String name,
            String profileRef,
            String appearance,
            String defaultOutfit,
            String outfitToday
    ) {
        this(id, name, profileRef, appearance, defaultOutfit, outfitToday, null);
    }

    public boolean registered() {
        return profileRef != null;
    }

    private static String normalizeId(String id) {
        String normalized = TextValidator.normalizeRequired(id, "등장인물 ID는 필수입니다.");
        if (!ID_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("등장인물 ID는 p1부터 p99까지의 형식이어야 합니다.");
        }
        return normalized;
    }

    private static String normalizeProfileRef(String profileRef) {
        if (profileRef == null || profileRef.isBlank()) {
            return null;
        }
        String normalized = profileRef.strip();
        if (!PROFILE_REF_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("캐릭터 프로필 참조는 c1부터 c99까지의 형식이어야 합니다.");
        }
        return normalized;
    }

    private static String normalizeOptional(String value, int maxLength, String fieldName) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return normalizeText(value.strip(), maxLength, fieldName);
    }

    private static String normalizeText(String value, int maxLength, String fieldName) {
        if (value.contains("\n") || value.contains("\r")) {
            throw new IllegalArgumentException("%s은 한 줄이어야 합니다.".formatted(fieldName));
        }
        if (value.codePointCount(0, value.length()) > maxLength) {
            throw new IllegalArgumentException("%s은 %d자 이하여야 합니다.".formatted(fieldName, maxLength));
        }
        return value;
    }

    private static void validateProfileFields(String profileRef, String appearance, String defaultOutfit) {
        if (profileRef != null && appearance == null) {
            throw new IllegalArgumentException("등록된 캐릭터는 외형이 필수입니다.");
        }
        if (profileRef == null && defaultOutfit != null) {
            throw new IllegalArgumentException("기본 의상은 등록된 캐릭터에만 지정할 수 있습니다.");
        }
    }
}
