package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterAppearance;
import com.harudle.character.domain.CharacterRole;
import com.harudle.character.domain.UserCharacter;
import com.harudle.character.domain.appearance.Accessory;
import com.harudle.character.domain.appearance.AppearanceOption;
import com.harudle.character.domain.appearance.BottomType;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.Eyewear;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.Headwear;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import com.harudle.character.domain.appearance.TopType;
import com.harudle.character.service.CharacterService;
import com.harudle.common.error.ApiErrorResponses;
import com.harudle.common.error.ErrorType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Arrays;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 캐릭터 외형 선택지의 코드와 한국어 라벨을 제공한다. 선택지 목록은 서버의 표현 사전 한 곳에서 관리한다. */
@Tag(name = "Character", description = "개인 맞춤 캐릭터")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/v1/characters/appearance-options")
class CharacterAppearanceOptionsController {

    private static final CharacterAppearanceOptionsResponse OPTIONS = new CharacterAppearanceOptionsResponse(
            Arrays.stream(CharacterRole.values())
                    .map(role -> new OptionResponse(role.name(), role.label()))
                    .toList(),
            options(HairStyle.values()),
            options(HairColor.values()),
            options(Eyewear.values()),
            options(Headwear.values()),
            options(TopType.values()),
            options(BottomType.values()),
            options(ClothingColor.values()),
            options(Accessory.values()),
            options(PetSpecies.values()),
            options(PetColor.values()),
            new LimitsResponse(
                    CharacterService.MAX_CHARACTER_COUNT,
                    UserCharacter.MAX_NAME_LENGTH,
                    UserCharacter.MAX_ALIAS_COUNT,
                    CharacterAppearance.MAX_ACCESSORY_COUNT,
                    UserCharacter.MAX_EXTRA_DESCRIPTION_LENGTH
            )
    );

    @Operation(summary = "캐릭터 외형 선택지 조회")
    @ApiErrorResponses({ErrorType.UNAUTHORIZED})
    @GetMapping
    CharacterAppearanceOptionsResponse findAll() {
        return OPTIONS;
    }

    private static List<OptionResponse> options(AppearanceOption[] values) {
        return Arrays.stream(values)
                .map(option -> new OptionResponse(option.name(), option.label()))
                .toList();
    }

    record CharacterAppearanceOptionsResponse(
            List<OptionResponse> roles,
            List<OptionResponse> hairStyles,
            List<OptionResponse> hairColors,
            List<OptionResponse> eyewear,
            List<OptionResponse> headwear,
            List<OptionResponse> tops,
            List<OptionResponse> bottoms,
            List<OptionResponse> clothingColors,
            List<OptionResponse> accessories,
            List<OptionResponse> petSpecies,
            List<OptionResponse> petColors,
            LimitsResponse limits
    ) {
    }

    record OptionResponse(String code, String label) {
    }

    record LimitsResponse(
            int maxCharacterCount,
            int maxNameLength,
            int maxAliasCount,
            int maxAccessoryCount,
            int maxExtraDescriptionLength
    ) {
    }
}
