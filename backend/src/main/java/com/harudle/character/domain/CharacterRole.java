package com.harudle.character.domain;

/**
 * 등록 캐릭터와 일기 작성자의 관계다.
 *
 * <p>{@code relation}은 스토리보드 요청의 등록 캐릭터 목록에 쓰는 영어 관계다.
 * 주인공은 1인칭 작성자와 연결하는 기준이므로 회원당 한 명만 둔다.
 */
public enum CharacterRole {

    PROTAGONIST("주인공", "protagonist"),
    FRIEND("친구", "friend"),
    FAMILY("가족", "family member"),
    PARTNER("연인", "partner"),
    COWORKER("동료", "coworker"),
    PET("반려동물", "pet"),
    OTHER("기타", "acquaintance");

    private final String label;
    private final String relation;

    CharacterRole(String label, String relation) {
        this.label = label;
        this.relation = relation;
    }

    public String label() {
        return label;
    }

    public String relation() {
        return relation;
    }

    public boolean pet() {
        return this == PET;
    }
}
