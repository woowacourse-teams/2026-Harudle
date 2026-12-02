package com.harudle.character.service;

import com.harudle.character.domain.CharacterRole;
import java.util.List;

/**
 * 캐릭터 등록과 수정에 쓰는 입력이다.
 *
 * @param appearance 사용자가 자유롭게 쓴 한국어 외형 설명. 사람은 비울 수 있다.
 */
public record CharacterCommand(CharacterRole role, String name, List<String> aliases, String appearance) {
}
