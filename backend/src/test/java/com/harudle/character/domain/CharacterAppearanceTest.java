package com.harudle.character.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.character.domain.appearance.Accessory;
import com.harudle.character.domain.appearance.ClothingColor;
import com.harudle.character.domain.appearance.HairColor;
import com.harudle.character.domain.appearance.HairStyle;
import com.harudle.character.domain.appearance.TopType;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class CharacterAppearanceTest {

    @Test
    @DisplayName("소품은 최대 3개이며 같은 소품을 두 번 고를 수 없다")
    void validateAccessories() {
        assertThatThrownBy(() -> appearanceWithAccessories(List.of(
                Accessory.BACKPACK, Accessory.SCARF, Accessory.WATCH, Accessory.NECKLACE)))
                .hasMessageContaining("최대 3개");
        assertThatThrownBy(() -> appearanceWithAccessories(List.of(Accessory.SCARF, Accessory.SCARF)))
                .hasMessageContaining("두 번");
        assertThat(appearanceWithAccessories(null).accessories()).isEmpty();
    }

    @Test
    @DisplayName("머리색만 고르고 머리 모양을 비울 수 없다")
    void requireHairStyleForHairColor() {
        assertThatThrownBy(() -> new CharacterAppearance(null, HairColor.BLONDE, null, null, null, null,
                List.of(), null))
                .hasMessageContaining("머리 모양");
    }

    @Test
    @DisplayName("상의와 하의를 고르면 종류는 필수다")
    void requireGarmentType() {
        assertThatThrownBy(() -> new CharacterAppearance(null, null, null, null,
                new CharacterAppearance.Top(null, ClothingColor.RED), null, List.of(), null))
                .hasMessageContaining("상의 종류");
    }

    @Test
    @DisplayName("선택지 코드만 JSON으로 저장되고 다시 읽힌다")
    void roundTripJson() throws Exception {
        JsonMapper mapper = JsonMapper.builder().build();
        CharacterAppearance appearance = new CharacterAppearance(HairStyle.HIGH_PONYTAIL, HairColor.BLACK, null,
                null, new CharacterAppearance.Top(TopType.STRIPED_SHIRT, ClothingColor.NAVY), null,
                List.of(Accessory.BACKPACK), null);

        String json = mapper.writeValueAsString(appearance);

        assertThat(json).contains("\"HIGH_PONYTAIL\"", "\"STRIPED_SHIRT\"").doesNotContain("ponytail");
        assertThat(mapper.readValue(json, CharacterAppearance.class)).isEqualTo(appearance);
    }

    private static CharacterAppearance appearanceWithAccessories(List<Accessory> accessories) {
        return new CharacterAppearance(null, null, null, null, null, null, accessories, null);
    }
}
