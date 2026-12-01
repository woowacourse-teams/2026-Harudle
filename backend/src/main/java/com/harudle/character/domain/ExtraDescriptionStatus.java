package com.harudle.character.domain;

/** 캐릭터 추가 특징의 영어 변환 상태다. */
public enum ExtraDescriptionStatus {

    /** 추가 특징이 없다. */
    NONE,
    /** 아직 변환하지 않았거나 변환에 실패했다. 그림에는 반영하지 않는다. */
    PENDING,
    /** 변환해서 그림에 반영한다. */
    APPLIED,
    /** 화풍이나 정책상 그릴 수 없어 반영하지 않는다. */
    REJECTED
}
