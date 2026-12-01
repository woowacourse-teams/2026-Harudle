package com.harudle.character.service.port;

import com.harudle.character.domain.ExtraDescriptionTranslation;

/**
 * 캐릭터 추가 특징의 한국어 원문을 이미지 프롬프트용 영어로 바꾼다.
 *
 * <p>얼굴, 피부, 체형처럼 화풍이 고정하는 특징은 빼고, 글자·로고·실존 인물처럼 그릴 수 없는 요청은 거절한다.
 * 제공자 호출이나 응답 처리에 실패하면 {@link CharacterTranslationUnavailableException}을 던진다.
 */
public interface CharacterDescriptionTranslator {

    ExtraDescriptionTranslation translate(String sourceText, boolean pet);

    /** 변환을 쓰지 않는 환경이다. 추가 특징은 변환 대기 상태로 남는다. */
    static CharacterDescriptionTranslator disabled() {
        return (sourceText, pet) -> {
            throw new CharacterTranslationUnavailableException("캐릭터 추가 특징 변환이 설정되지 않았습니다.", null);
        };
    }
}
