package com.harudle.character.domain;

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
import com.harudle.character.domain.exception.InvalidCharacterException;
import java.util.List;

/**
 * 캐릭터 외형 선택지 묶음이다. DB에는 JSON으로 선택지 코드만 저장한다.
 *
 * <p>사람 캐릭터는 머리, 안경, 머리 소품, 기본 상의와 하의, 소품을 고르고 반려동물 정보는 비운다.
 * 반려동물 캐릭터는 종과 색을 고르고 사람 항목은 비운다. 고르지 않은 항목은 null이며,
 * 머리를 고르지 않은 사람 캐릭터는 화풍의 기본 참조 머리로 그린다.
 */
public record CharacterAppearance(
        HairStyle hairStyle,
        HairColor hairColor,
        Eyewear eyewear,
        Headwear headwear,
        Top top,
        Bottom bottom,
        List<Accessory> accessories,
        Pet pet
) {

    public static final int MAX_ACCESSORY_COUNT = 3;

    public CharacterAppearance {
        accessories = accessories == null ? List.of() : List.copyOf(accessories);
        if (accessories.size() > MAX_ACCESSORY_COUNT) {
            throw new InvalidCharacterException(
                    "appearance.accessories",
                    "소품은 최대 %d개까지 고를 수 있습니다.".formatted(MAX_ACCESSORY_COUNT)
            );
        }
        if (accessories.stream().distinct().count() != accessories.size()) {
            throw new InvalidCharacterException("appearance.accessories", "같은 소품을 두 번 고를 수 없습니다.");
        }
        if (hairColor != null && hairStyle == null) {
            throw new InvalidCharacterException("appearance.hairStyle", "머리색을 고르려면 머리 모양도 골라야 합니다.");
        }
        if (top != null && top.type() == null) {
            throw new InvalidCharacterException("appearance.top.type", "상의 종류는 필수입니다.");
        }
        if (bottom != null && bottom.type() == null) {
            throw new InvalidCharacterException("appearance.bottom.type", "하의 종류는 필수입니다.");
        }
    }

    public static CharacterAppearance pet(PetSpecies species, PetColor color, ClothingColor collarColor) {
        return new CharacterAppearance(null, null, null, null, null, null, List.of(),
                new Pet(species, color, collarColor));
    }

    /** 역할에 맞는 항목만 채웠는지 검사한다. */
    void validateFor(CharacterRole role) {
        if (role.pet()) {
            validatePet();
            return;
        }
        if (pet != null) {
            throw new InvalidCharacterException("appearance.pet", "반려동물 정보는 반려동물 캐릭터에만 고를 수 있습니다.");
        }
    }

    private void validatePet() {
        if (pet == null || pet.species() == null || pet.color() == null) {
            throw new InvalidCharacterException("appearance.pet", "반려동물 캐릭터는 종과 색이 필수입니다.");
        }
        if (hairStyle != null || hairColor != null || eyewear != null || headwear != null
                || top != null || bottom != null || !accessories.isEmpty()) {
            throw new InvalidCharacterException(
                    "appearance",
                    "반려동물 캐릭터에는 머리, 안경, 모자, 의상과 소품을 고를 수 없습니다."
            );
        }
    }

    public record Top(TopType type, ClothingColor color) {
    }

    public record Bottom(BottomType type, ClothingColor color) {
    }

    public record Pet(PetSpecies species, PetColor color, ClothingColor collarColor) {
    }
}
