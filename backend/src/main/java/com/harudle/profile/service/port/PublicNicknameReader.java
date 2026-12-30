package com.harudle.profile.service.port;

import java.util.Optional;
import java.util.UUID;

/** 알림 문구처럼 닉네임만 필요한 곳에서 공개 닉네임을 읽는다. 프로필 이미지 주소는 만들지 않는다. */
public interface PublicNicknameReader {

    /**
     * {@link PublicProfileReader}가 공개하는 회원과 같은 조건(탈퇴하지 않았고 닉네임과 프로필 이미지가 배정됨)으로
     * 닉네임을 읽는다. 조건에 맞지 않거나 없는 회원이면 빈 값을 반환한다. 입력은 null을 허용하지 않는다.
     */
    Optional<String> findNickname(UUID userId);
}
