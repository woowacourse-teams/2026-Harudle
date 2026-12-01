package com.harudle.character.service;

import com.harudle.character.domain.CharacterAppearance;
import com.harudle.character.domain.CharacterRole;
import java.util.List;

public record CharacterCommand(
        CharacterRole role,
        String name,
        List<String> aliases,
        CharacterAppearance appearance,
        String extraDescription
) {
}
