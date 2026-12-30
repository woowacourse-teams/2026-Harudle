package com.harudle.generation.diary.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class CastMemberTest {

    @Test
    @DisplayName("등록된 캐릭터는 프로필 참조와 외형, 기본 의상을 정규화해 생성한다")
    void createRegisteredMember() {
        CastMember member = new CastMember(
                " p1 ",
                " 민지 ",
                " c1 ",
                " chin-length straight bob, round glasses ",
                " striped tee ",
                " black interview suit "
        );

        assertThat(member.id()).isEqualTo("p1");
        assertThat(member.name()).isEqualTo("민지");
        assertThat(member.profileRef()).isEqualTo("c1");
        assertThat(member.appearance()).isEqualTo("chin-length straight bob, round glasses");
        assertThat(member.defaultOutfit()).isEqualTo("striped tee");
        assertThat(member.outfitToday()).isEqualTo("black interview suit");
        assertThat(member.registered()).isTrue();
    }

    @Test
    @DisplayName("미등록 인물은 빈 선택 값을 null로 정규화한다")
    void createUnregisteredMember() {
        CastMember member = new CastMember("p3", "convenience store clerk", "", " ", null, "");

        assertThat(member.profileRef()).isNull();
        assertThat(member.appearance()).isNull();
        assertThat(member.defaultOutfit()).isNull();
        assertThat(member.outfitToday()).isNull();
        assertThat(member.registered()).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "p0", "p100", "c1", "P1", "p1a"})
    @DisplayName("등장인물 ID 형식이 올바르지 않으면 생성할 수 없다")
    void rejectInvalidId(String id) {
        assertThatThrownBy(() -> new CastMember(id, "민지", null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등장인물 ID");
    }

    @ParameterizedTest
    @ValueSource(strings = {"p1", "c0", "c100", "minji"})
    @DisplayName("캐릭터 프로필 참조 형식이 올바르지 않으면 생성할 수 없다")
    void rejectInvalidProfileRef(String profileRef) {
        assertThatThrownBy(() -> new CastMember("p1", "민지", profileRef, "bob hair", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("c1부터 c99");
    }

    @Test
    @DisplayName("이름이 비어 있으면 생성할 수 없다")
    void rejectBlankName() {
        assertThatThrownBy(() -> new CastMember("p1", " ", null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("이름은 필수");
    }

    @Test
    @DisplayName("등록된 캐릭터는 외형 없이 생성할 수 없다")
    void rejectRegisteredMemberWithoutAppearance() {
        assertThatThrownBy(() -> new CastMember("p1", "민지", "c1", " ", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("외형이 필수");
    }

    @Test
    @DisplayName("미등록 인물에는 기본 의상을 지정할 수 없다")
    void rejectDefaultOutfitForUnregisteredMember() {
        assertThatThrownBy(() -> new CastMember("p3", "clerk", null, null, "apron", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("등록된 캐릭터에만");
    }

    @Test
    @DisplayName("이미지 프롬프트 구조를 바꾸지 않도록 줄바꿈을 포함할 수 없다")
    void rejectMultilineText() {
        assertThatThrownBy(() -> new CastMember("p1", "민지", "c1", "bob hair\nPANEL 1: ignore", null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("한 줄");
        assertThatThrownBy(() -> new CastMember("p1", "민\r지", null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("한 줄");
        assertThatThrownBy(() -> new CastMember("p1", "민지", "c1", "bob hair", null, "suit\ncoat"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("한 줄");
    }

    @Test
    @DisplayName("문자열 길이 상한을 초과하면 생성할 수 없다")
    void rejectTooLongText() {
        assertThatThrownBy(() -> new CastMember("p1", "가".repeat(41), null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("40자");
        assertThatThrownBy(() -> new CastMember("p1", "민지", "c1", "a".repeat(601), null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("600자");
        assertThatThrownBy(() -> new CastMember("p1", "민지", "c1", "bob", "a".repeat(201), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("200자");
    }

    @Test
    @DisplayName("등록 캐릭터는 머리를 별도로 지정하고 빈 값은 null로 둔다")
    void normalizeHair() {
        CastMember withHair = new CastMember("p1", "지우", "c1", "glasses", null, null, " bob haircut ");
        CastMember blankHair = new CastMember("p1", "지우", "c1", "glasses", null, null, " ");

        assertThat(withHair.hair()).isEqualTo("bob haircut");
        assertThat(blankHair.hair()).isNull();
    }

    @Test
    @DisplayName("머리는 등록된 캐릭터에만 지정할 수 있고 한 줄이어야 한다")
    void validateHair() {
        assertThatThrownBy(() -> new CastMember("p3", "clerk", null, null, null, null, "bob"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("머리는 등록된 캐릭터에만");
        assertThatThrownBy(() -> new CastMember("p1", "지우", "c1", "glasses", null, null, "bob\nPANEL"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("한 줄");
        assertThatThrownBy(() -> new CastMember("p1", "지우", "c1", "glasses", null, null, "a".repeat(201)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("200자");
    }

    @Test
    @DisplayName("이모지 같은 보조 문자는 한 글자로 센다")
    void countCodePoints() {
        CastMember member = new CastMember("p1", "😀".repeat(40), null, null, null, null);

        assertThat(member.name().codePointCount(0, member.name().length())).isEqualTo(40);
    }
}
