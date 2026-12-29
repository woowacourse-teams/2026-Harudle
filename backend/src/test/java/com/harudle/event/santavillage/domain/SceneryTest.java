package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.event.santavillage.domain.exception.SantaVillageSceneryFullException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SceneryTest {

    private static final Placement ORIGIN = new Placement(0, 0, 0);
    private static final Placement MOVED = new Placement(-8.2, 0.6, 0.4);

    @Test
    @DisplayName("소문자로 시작하고 소문자, 숫자, -만 쓰는 1~24자 열쇠를 받는다")
    void acceptsKeysWithinFormat() {
        List<String> keys = List.of("a", "fence", "fir-1", "cabin-2", "a-", "a" + "b".repeat(23));

        for (String key : keys) {
            assertThat(new Scenery(Map.of(key, ORIGIN)).placements()).as(key).containsOnlyKeys(key);
        }
    }

    @Test
    @DisplayName("빈 열쇠, 숫자나 -로 시작하거나 대문자, 밑줄, 공백, 한글이 섞이거나 25자인 열쇠를 거절한다")
    void rejectsKeysOutsideFormat() {
        List<String> keys = List.of("", "1fir", "-fir", "Fence", "fir_1", "fir 1", "울타리", "a" + "b".repeat(24));

        for (String key : keys) {
            assertThatThrownBy(() -> new Scenery(Map.of(key, ORIGIN)))
                    .as(key)
                    .isInstanceOf(IllegalArgumentException.class);
        }
        Map<String, Placement> nullKey = new HashMap<>();
        nullKey.put(null, ORIGIN);
        assertThatThrownBy(() -> new Scenery(nullKey)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("자리가 빠진 조각을 거절한다")
    void rejectsMissingPlacement() {
        Map<String, Placement> missing = new HashMap<>();
        missing.put("fence", null);

        assertThatThrownBy(() -> new Scenery(missing)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Scenery.from(Arrays.asList(new SceneryPiece("fence", null))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Scenery.from(Arrays.asList((SceneryPiece) null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Scenery.from(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("서로 다른 조각은 32개까지 두고 33개는 거절한다")
    void capsDistinctKeysAtThirtyTwo() {
        assertThat(new Scenery(keys(32)).placements()).hasSize(32);
        assertThatThrownBy(() -> new Scenery(keys(33))).isInstanceOf(SantaVillageSceneryFullException.class);
    }

    @Test
    @DisplayName("한 번에 보내는 조각은 같은 열쇠가 섞여도 32개까지만 받고, 같은 열쇠는 마지막 자리를 쓴다")
    void readsRequestPiecesWithLastPlacementWinning() {
        Scenery scenery = Scenery.from(List.of(new SceneryPiece("fence", ORIGIN), new SceneryPiece("fence", MOVED)));
        assertThat(scenery.placements()).containsExactly(Map.entry("fence", MOVED));

        List<SceneryPiece> repeated = new ArrayList<>();
        IntStream.range(0, 33).forEach(index -> repeated.add(new SceneryPiece("fence", ORIGIN)));
        assertThatThrownBy(() -> Scenery.from(repeated)).isInstanceOf(SantaVillageSceneryFullException.class);
    }

    @Test
    @DisplayName("열쇠 오름차순으로 내보낸다")
    void listsPiecesInKeyOrder() {
        Scenery scenery = Scenery.from(List.of(new SceneryPiece("sleigh", ORIGIN), new SceneryPiece("cabin-1", MOVED),
                new SceneryPiece("fir-2", ORIGIN)));

        assertThat(scenery.pieces()).extracting(SceneryPiece::key).containsExactly("cabin-1", "fir-2", "sleigh");
    }

    @Test
    @DisplayName("옮긴 조각을 합치면 같은 열쇠는 덮어쓰고 보내지 않은 열쇠는 그대로 둔다")
    void mergesMovedPiecesOverSavedOnes() {
        Scenery saved = new Scenery(Map.of("fence", ORIGIN, "sign", ORIGIN));

        Scenery merged = saved.merge(new Scenery(Map.of("fence", MOVED, "santa", MOVED)));

        assertThat(merged.placements()).containsExactly(
                Map.entry("fence", MOVED), Map.entry("santa", MOVED), Map.entry("sign", ORIGIN));
    }

    @Test
    @DisplayName("합친 뒤 서로 다른 조각이 33개가 되면 거절한다")
    void rejectsMergeBeyondThirtyTwo() {
        Scenery saved = new Scenery(keys(32));

        assertThat(saved.merge(new Scenery(Map.of("piece-0", MOVED))).placements()).hasSize(32);
        assertThatThrownBy(() -> saved.merge(new Scenery(Map.of("fence", MOVED))))
                .isInstanceOf(SantaVillageSceneryFullException.class);
    }

    private static Map<String, Placement> keys(int count) {
        Map<String, Placement> placements = new HashMap<>();
        IntStream.range(0, count).forEach(index -> placements.put("piece-" + index, ORIGIN));
        return placements;
    }
}
