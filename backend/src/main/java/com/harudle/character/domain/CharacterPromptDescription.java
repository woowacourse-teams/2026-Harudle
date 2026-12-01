package com.harudle.character.domain;

import com.harudle.character.domain.appearance.AppearanceOption;
import com.harudle.character.domain.appearance.HairStyle;
import java.util.ArrayList;
import java.util.List;

/**
 * 캐릭터 외형을 이미지 프롬프트용 영어 문장으로 바꾼 결과다.
 *
 * <p>선택지 코드는 표현 사전으로 항상 같은 문장이 된다. 추가 특징은 저장 시 변환한 영어 문장이 있을 때만
 * 외형 끝에 붙이며, 변환 전의 한국어 원문은 프롬프트에 넣지 않는다.
 *
 * @param appearance 머리와 기본 의상을 뺀 외형. 사람은 {@code human-form}, 반려동물은 {@code nonhuman:}으로 시작한다.
 * @param hair 머리 모양과 머리색. 고르지 않았으면 null이며 화풍의 기본 참조 머리를 쓴다.
 * @param defaultOutfit 기본 상의와 하의. 고르지 않았으면 null이다.
 */
public record CharacterPromptDescription(String appearance, String hair, String defaultOutfit) {

    private static final String HUMAN_FORM = "human-form";
    private static final String NONHUMAN = "nonhuman";

    public static CharacterPromptDescription from(UserCharacter character) {
        CharacterAppearance appearance = character.getAppearance();
        String extra = character.getExtraDescriptionEn();
        if (character.getRole().pet()) {
            return new CharacterPromptDescription(withExtra(describePet(appearance.pet()), extra), null, null);
        }
        return new CharacterPromptDescription(
                withExtra(describeHuman(appearance), extra),
                describeHair(appearance),
                describeOutfit(appearance)
        );
    }

    private static String describeHuman(CharacterAppearance appearance) {
        List<String> parts = new ArrayList<>();
        parts.add(HUMAN_FORM);
        addPhrase(parts, appearance.eyewear());
        addPhrase(parts, appearance.headwear());
        appearance.accessories().forEach(accessory -> addPhrase(parts, accessory));
        return String.join("; ", parts);
    }

    private static String describePet(CharacterAppearance.Pet pet) {
        String body = NONHUMAN + ": " + pet.color().phrase() + " " + pet.species().phrase();
        if (pet.collarColor() == null) {
            return body;
        }
        return body + "; " + pet.collarColor().phrase() + " collar";
    }

    private static String describeHair(CharacterAppearance appearance) {
        if (appearance.hairStyle() == null) {
            return null;
        }
        if (appearance.hairStyle() == HairStyle.BALD || appearance.hairColor() == null) {
            return appearance.hairStyle().phrase();
        }
        return appearance.hairStyle().phrase() + ", " + appearance.hairColor().phrase();
    }

    private static String describeOutfit(CharacterAppearance appearance) {
        List<String> parts = new ArrayList<>();
        if (appearance.top() != null) {
            parts.add(colored(appearance.top().color(), appearance.top().type()));
        }
        if (appearance.bottom() != null) {
            parts.add(colored(appearance.bottom().color(), appearance.bottom().type()));
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }

    private static String colored(AppearanceOption color, AppearanceOption item) {
        return color == null ? item.phrase() : color.phrase() + " " + item.phrase();
    }

    private static void addPhrase(List<String> parts, AppearanceOption option) {
        if (option != null) {
            parts.add(option.phrase());
        }
    }

    private static String withExtra(String appearance, String extra) {
        return extra == null ? appearance : appearance + "; " + extra;
    }
}
