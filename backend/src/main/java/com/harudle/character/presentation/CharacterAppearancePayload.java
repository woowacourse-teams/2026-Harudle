package com.harudle.character.presentation;

import com.harudle.character.domain.CharacterAppearance;
import com.harudle.character.domain.appearance.Accessory;
import com.harudle.character.domain.appearance.BottomType;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.Eyewear;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.Headwear;
import com.harudle.character.domain.appearance.PetColor;
import com.harudle.character.domain.appearance.PetSpecies;
import com.harudle.character.domain.appearance.TopType;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * 캐릭터 외형 선택지 코드다. 요청과 응답에 같은 모양을 쓴다.
 *
 * <p>코드 목록과 한국어 라벨은 {@code GET /api/v1/characters/appearance-options}로 조회한다.
 * 사람 캐릭터는 {@code pet}을 비우고, 반려동물 캐릭터는 {@code pet}만 채운다.
 */
@Schema(description = "캐릭터 외형 선택지 코드")
public record CharacterAppearancePayload(
        @Schema(description = "머리 모양. 비우면 기본 머리로 그립니다.") HairStyle hairStyle,
        @Schema(description = "머리색. 머리 모양을 고른 경우에만 지정합니다.") HairColor hairColor,
        Eyewear eyewear,
        Headwear headwear,
        TopPayload top,
        BottomPayload bottom,
        @Schema(description = "소품, 최대 3개") List<Accessory> accessories,
        PetPayload pet
) {

    static CharacterAppearancePayload from(CharacterAppearance appearance) {
        return new CharacterAppearancePayload(
                appearance.hairStyle(),
                appearance.hairColor(),
                appearance.eyewear(),
                appearance.headwear(),
                appearance.top() == null ? null
                        : new TopPayload(appearance.top().type(), appearance.top().color()),
                appearance.bottom() == null ? null
                        : new BottomPayload(appearance.bottom().type(), appearance.bottom().color()),
                appearance.accessories(),
                appearance.pet() == null ? null
                        : new PetPayload(appearance.pet().species(), appearance.pet().color(),
                                appearance.pet().collarColor())
        );
    }

    CharacterAppearance toDomain() {
        return new CharacterAppearance(
                hairStyle,
                hairColor,
                eyewear,
                headwear,
                top == null ? null : new CharacterAppearance.Top(top.type(), top.color()),
                bottom == null ? null : new CharacterAppearance.Bottom(bottom.type(), bottom.color()),
                accessories,
                pet == null ? null : new CharacterAppearance.Pet(pet.species(), pet.color(), pet.collarColor())
        );
    }

    public record TopPayload(TopType type, ClothingColor color) {
    }

    public record BottomPayload(BottomType type, ClothingColor color) {
    }

    public record PetPayload(PetSpecies species, PetColor color, ClothingColor collarColor) {
    }
}
