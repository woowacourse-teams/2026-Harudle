package com.harudle.character.domain.appearance;

/**
 * 캐릭터 외형 선택지다.
 *
 * <p>DB와 API에는 enum 이름(코드)만 저장하고 주고받는다. 화면에는 한국어 라벨을, 이미지 프롬프트에는
 * 영어 표현을 쓴다. 같은 코드는 항상 같은 영어 표현으로 바뀌므로 일기마다 같은 외형 문장이 들어간다.
 */
public interface AppearanceOption {

    String name();

    String label();

    String phrase();
}
