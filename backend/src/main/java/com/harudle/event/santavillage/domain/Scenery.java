package com.harudle.event.santavillage.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import com.harudle.event.santavillage.domain.exception.SantaVillageSceneryFullException;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;

/**
 * 주인이 옮긴 처음 조각(기본 풍경)의 자리. 옮기지 않은 조각은 담지 않는다.
 * 어떤 열쇠가 실제 조각인지와 기본 자리는 FE만 안다.
 */
public record Scenery(Map<String, Placement> placements) {

    public static final int MAX_PIECES = 32;
    private static final Pattern KEY = Pattern.compile("[a-z][a-z0-9-]{0,23}");

    public Scenery {
        if (placements == null) {
            throw new IllegalArgumentException("처음 조각 자리는 필수입니다.");
        }
        if (placements.size() > MAX_PIECES) {
            throw new SantaVillageSceneryFullException();
        }
        placements.forEach(Scenery::requireEntry);
        placements = Collections.unmodifiableMap(new TreeMap<>(placements));
    }

    public static Scenery empty() {
        return new Scenery(Map.of());
    }

    /** 요청 본문의 조각 목록. 같은 열쇠가 여러 번 오면 마지막 자리를 쓴다. */
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    public static Scenery from(List<SceneryPiece> pieces) {
        if (pieces == null) {
            throw new IllegalArgumentException("옮길 처음 조각 목록은 필수입니다.");
        }
        if (pieces.size() > MAX_PIECES) {
            throw new SantaVillageSceneryFullException();
        }
        Map<String, Placement> placements = new HashMap<>();
        for (SceneryPiece piece : pieces) {
            if (piece == null) {
                throw new IllegalArgumentException("옮길 처음 조각은 비어 있을 수 없습니다.");
            }
            placements.put(piece.key(), piece.placement());
        }
        return new Scenery(placements);
    }

    public Scenery merge(Scenery moved) {
        Map<String, Placement> merged = new HashMap<>(placements);
        merged.putAll(moved.placements);
        return new Scenery(merged);
    }

    @JsonValue
    public List<SceneryPiece> pieces() {
        return placements.entrySet().stream()
                .map(entry -> new SceneryPiece(entry.getKey(), entry.getValue()))
                .toList();
    }

    private static void requireEntry(String key, Placement placement) {
        if (key == null || !KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("조각 열쇠는 영문 소문자로 시작하는 소문자, 숫자, - 1~24자여야 합니다.");
        }
        if (placement == null) {
            throw new IllegalArgumentException("조각 자리는 필수입니다.");
        }
    }
}
