package com.harudle.character.domain;

/** 캐릭터 외형 설명의 영어 변환 상태다. */
public enum AppearanceStatus {

    /** 외형 설명이 없다. 기본 모습으로 그린다. */
    NONE,
    /** 아직 변환하지 않았거나 변환에 실패했다. 변환할 때까지 기본 모습으로 그린다. */
    PENDING,
    /** 변환해서 그림에 반영한다. */
    APPLIED,
    /** 화풍이나 정책상 그릴 수 없어 기본 모습으로 그린다. */
    REJECTED
}
