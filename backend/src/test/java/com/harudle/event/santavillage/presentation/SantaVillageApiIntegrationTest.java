package com.harudle.event.santavillage.presentation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.auth.application.AccessTokenService;
import com.harudle.generation.diary.service.port.ImageStorageException;
import com.harudle.generation.diary.service.port.ImageUrlProvider;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import com.harudle.support.MockMvcIntegrationTest;
import io.restassured.http.ContentType;
import io.restassured.module.mockmvc.RestAssuredMockMvc;
import io.restassured.module.mockmvc.response.MockMvcResponse;
import jakarta.persistence.EntityManager;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Testcontainers;

@MockMvcIntegrationTest
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class SantaVillageApiIntegrationTest {

    private static final String VILLAGES = "/api/v1/santa-villages";
    private static final String PUBLIC_VILLAGES = "/api/v1/public/santa-villages/";
    private static final String PHOTOS = VILLAGES + "/photos";
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10};
    private static final Instant BEFORE_OPENING = Instant.parse("2026-12-24T14:59:59Z");
    private static final Instant AFTER_OPENING = Instant.parse("2026-12-24T15:00:00Z");
    private static final Instant AFTER_CLOSING = Instant.parse("2026-12-25T15:00:00Z");
    private static final Instant DAY_BEFORE = BEFORE_OPENING.minus(1, ChronoUnit.DAYS);
    private static final Instant TWO_DAYS_BEFORE = BEFORE_OPENING.minus(2, ChronoUnit.DAYS);
    private static final MutableClock CLOCK = new MutableClock();
    private static final String TEDDY = """
            {"main": {"kind": "teddy", "look": {"main": "#a8703f"}, "yaw": 0.22}}
            """;

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private AccessTokenService accessTokens;
    @Autowired private EntityManager entityManager;
    @MockitoBean private ImageUrlProvider images;
    @TestBean(name = "serviceClock") private Clock serviceClock;

    static Clock serviceClock() {
        return CLOCK;
    }

    @BeforeEach
    void setUp() {
        RestAssuredMockMvc.mockMvc(mvc);
        CLOCK.set(BEFORE_OPENING);
    }

    @AfterEach
    void tearDown() {
        RestAssuredMockMvc.reset();
    }

    @Test
    @DisplayName("회원은 마을을 하나만 만들고, 누구나 토큰 없이 마을을 구경한다")
    void createsOneVillageAndShowsItWithoutToken() {
        UUID owner = member();

        var created = post(owner, VILLAGES, TEDDY);
        assertThat(created.statusCode()).isEqualTo(201);
        String villageId = created.jsonPath().getString("villageId");
        assertThat(created.header(HttpHeaders.LOCATION)).isEqualTo(PUBLIC_VILLAGES + villageId);

        var visited = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId);
        assertThat(visited.statusCode()).isEqualTo(200);
        assertThat(visited.jsonPath().getString("ownerNickname")).isEqualTo(nickname(owner));
        assertThat(visited.jsonPath().getString("main.kind")).isEqualTo("teddy");
        assertThat(visited.jsonPath().getString("main.look.main")).isEqualTo("#a8703f");
        assertThat(visited.jsonPath().getDouble("main.yaw")).isEqualTo(0.22);
        assertThat(visited.jsonPath().getList("pieces")).isEmpty();
        assertThat(visited.jsonPath().getInt("letterCount")).isZero();
        assertThat(visited.jsonPath().getString("opensAt")).isEqualTo("2026-12-25T00:00:00+09:00");
        assertThat(visited.jsonPath().getString("closesAt")).isEqualTo("2026-12-26T00:00:00+09:00");
        assertThat(get(owner, VILLAGES + "/me").jsonPath().getString("villageId")).isEqualTo(villageId);

        assertError(post(owner, VILLAGES, TEDDY), 409, "SANTA_VILLAGE_ALREADY_EXISTS");
        assertError(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + UUID.randomUUID()), 404,
                "SANTA_VILLAGE_NOT_FOUND");
        assertError(get(member(), VILLAGES + "/me"), 404, "SANTA_VILLAGE_NOT_FOUND");
        assertThat(RestAssuredMockMvc.given().get(VILLAGES + "/me").statusCode()).isEqualTo(401);
    }

    @Test
    @DisplayName("알 수 없는 종류, 7개 이상의 꾸밈, 범위 밖이나 빠진 방향은 400으로 거절한다")
    void rejectsInvalidMainPiece() {
        UUID owner = member();

        assertError(post(owner, VILLAGES, """
                {"main": {"kind": "reindeer", "look": {}, "yaw": 0}}
                """), 400, "VALIDATION_ERROR");
        assertError(post(owner, VILLAGES, """
                {"main": {"kind": "tree", "look": {"a": 1, "b": 1, "c": 1, "d": 1, "e": 1, "f": 1, "g": 1}, "yaw": 0}}
                """), 400, "VALIDATION_ERROR");
        assertError(post(owner, VILLAGES, """
                {"main": {"kind": "tree", "look": {}, "yaw": 3.2}}
                """), 400, "VALIDATION_ERROR");
        assertError(post(owner, VILLAGES, """
                {"main": {"kind": "tree", "look": {}}}
                """), 400, "VALIDATION_ERROR");
        assertError(post(owner, VILLAGES, """
                {"main": {"kind": "tree", "look": {}, "yaw": null}}
                """), 400, "VALIDATION_ERROR");
        assertError(post(owner, VILLAGES, "{}"), 400, "VALIDATION_ERROR");
    }

    @Test
    @DisplayName("조각 자리의 x, z, 방향이 빠지면 0으로 두지 않고 400으로 거절한다")
    void rejectsPlacementWithMissingCoordinate() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        String letterId = post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0.5))
                .jsonPath().getString("letterId");

        for (String placement : new String[] {"{\"z\": 1, \"yaw\": 0}", "{\"x\": 1, \"yaw\": 0}",
                "{\"x\": 1, \"z\": 1}"}) {
            assertError(post(friend, letters(villageId), """
                    {"senderName": "유나", "generationId": "%s",
                     "piece": {"kind": "cat", "look": {}, "size": "SMALL", "placement": %s}}
                    """.formatted(comic(friend, "SUCCEEDED"), placement)), 400, "VALIDATION_ERROR");
            assertError(patch(owner, """
                    {"placements": [{"letterId": "%s", "placement": %s}]}
                    """.formatted(letterId, placement)), 400, "VALIDATION_ERROR");
        }
        var unchanged = get(owner, VILLAGES + "/me");
        assertThat(unchanged.jsonPath().getList("pieces")).hasSize(1);
        assertThat(unchanged.jsonPath().getDouble("pieces[0].placement.yaw")).isEqualTo(0.5);
    }

    @Test
    @DisplayName("친구가 완성된 만화로 편지를 보내면 조각이 놓이고, 같은 생성으로 다시 보내면 처음 편지를 돌려준다")
    void sendsLetterAndReturnsSameLetterOnResend() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        UUID generation = comic(friend, "SUCCEEDED");

        var sent = post(friend, letters(villageId), letter("유나", generation, "snowman", 0.3));
        assertThat(sent.statusCode()).isEqualTo(201);
        String letterId = sent.jsonPath().getString("letterId");
        assertThat(sent.jsonPath().getString("piece.letterId")).isEqualTo(letterId);
        assertThat(sent.jsonPath().getString("piece.senderName")).isEqualTo("유나");
        assertThat(sent.jsonPath().getString("piece.kind")).isEqualTo("snowman");
        assertThat(sent.jsonPath().getString("piece.look.main")).isEqualTo("#2f6d4f");
        assertThat(sent.jsonPath().getString("piece.size")).isEqualTo("LARGE");
        assertThat(sent.jsonPath().getDouble("piece.placement.x")).isEqualTo(-8.0);
        assertThat(sent.jsonPath().getDouble("piece.placement.z")).isEqualTo(-1.5);
        assertThat(sent.jsonPath().getDouble("piece.placement.yaw")).isEqualTo(0.3);

        var resent = post(friend, letters(villageId), letter("다른 이름", generation, "cat", 0));
        assertThat(resent.statusCode()).isEqualTo(200);
        assertThat(resent.jsonPath().getString("letterId")).isEqualTo(letterId);
        assertThat(resent.jsonPath().getString("piece.senderName")).isEqualTo("유나");
        assertThat(resent.jsonPath().getString("piece.kind")).isEqualTo("snowman");

        var visited = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId);
        assertThat(visited.jsonPath().getInt("letterCount")).isEqualTo(1);
        assertThat(visited.jsonPath().getList("pieces.letterId")).containsExactly(letterId);
    }

    @Test
    @DisplayName("자기 마을, 완성되지 않았거나 남의 만화, 다른 마을에 보낸 만화와 마감 뒤 편지를 거절한다")
    void rejectsLettersThatCannotBeAdmitted() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        UUID other = member();
        String otherVillageId = village(other);

        assertError(post(owner, letters(villageId), letter("나", comic(owner, "SUCCEEDED"), "cat", 0)), 403,
                "SANTA_VILLAGE_OWN_VILLAGE");
        assertError(post(friend, letters(villageId), letter("유나", comic(friend, "PENDING"), "cat", 0)), 409,
                "SANTA_VILLAGE_COMIC_NOT_READY");
        assertError(post(friend, letters(villageId), letter("유나", comic(other, "SUCCEEDED"), "cat", 0)), 409,
                "SANTA_VILLAGE_COMIC_NOT_READY");
        assertError(post(friend, letters(villageId), letter("유나", UUID.randomUUID(), "cat", 0)), 409,
                "SANTA_VILLAGE_COMIC_NOT_READY");

        UUID sentElsewhere = comic(friend, "SUCCEEDED");
        assertThat(post(friend, letters(otherVillageId), letter("유나", sentElsewhere, "cat", 0)).statusCode())
                .isEqualTo(201);
        assertError(post(friend, letters(villageId), letter("유나", sentElsewhere, "cat", 0)), 409,
                "SANTA_VILLAGE_COMIC_ALREADY_SENT");

        assertError(post(friend, letters(UUID.randomUUID().toString()), letter("유나", comic(friend, "SUCCEEDED"),
                "cat", 0)), 404, "SANTA_VILLAGE_NOT_FOUND");
        assertError(post(friend, letters(villageId), letter("", comic(friend, "SUCCEEDED"), "cat", 0)), 400,
                "VALIDATION_ERROR");
        assertError(post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 4)), 400,
                "VALIDATION_ERROR");

        CLOCK.set(AFTER_CLOSING);
        assertError(post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0)), 409,
                "SANTA_VILLAGE_CLOSED");
        var resentAfterClosing = post(friend, letters(otherVillageId), letter("유나", sentElsewhere, "cat", 0));
        assertThat(resentAfterClosing.statusCode()).isEqualTo(200);
    }

    @Test
    @DisplayName("주인은 편지가 모이는 곳을 바꾸고 친구 조각을 옮기며, 다른 마을의 조각이 섞이면 아무것도 바꾸지 않는다")
    void ownerEditsMainAndMovesPieces() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        String letterId = post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0))
                .jsonPath().getString("letterId");
        UUID other = member();
        String otherVillage = village(other);
        String foreignLetterId = post(friend, letters(otherVillage), letter("유나", comic(friend, "SUCCEEDED"),
                "dog", 0)).jsonPath().getString("letterId");

        var edited = patch(owner, """
                {"main": {"kind": "santa", "look": {}, "yaw": -1.0},
                 "placements": [{"letterId": "%s", "placement": {"x": 30, "z": 10, "yaw": 1.5}}]}
                """.formatted(letterId));
        assertThat(edited.statusCode()).isEqualTo(200);
        assertThat(edited.jsonPath().getString("main.kind")).isEqualTo("santa");
        assertThat(edited.jsonPath().getDouble("pieces[0].placement.x")).isEqualTo(30.0);
        assertThat(edited.jsonPath().getDouble("pieces[0].placement.yaw")).isEqualTo(1.5);

        assertError(patch(owner, """
                {"main": {"kind": "tree", "look": {}, "yaw": 0},
                 "placements": [{"letterId": "%s", "placement": {"x": 0, "z": 0, "yaw": 0}},
                                {"letterId": "%s", "placement": {"x": 0, "z": 0, "yaw": 0}}]}
                """.formatted(letterId, foreignLetterId)), 400, "SANTA_VILLAGE_LETTER_NOT_FOUND");
        var unchanged = get(owner, VILLAGES + "/me");
        assertThat(unchanged.jsonPath().getString("main.kind")).isEqualTo("santa");
        assertThat(unchanged.jsonPath().getDouble("pieces[0].placement.x")).isEqualTo(30.0);
    }

    @Test
    @DisplayName("주인이 옮긴 처음 조각만 열쇠 순서로 저장되고, 다른 열쇠를 옮겨도 앞의 자리가 남고 같은 열쇠는 덮어쓴다")
    void ownerMovesStarterPiecesAndFriendsSeeThem() {
        UUID owner = member();
        var created = post(owner, VILLAGES, TEDDY);
        String villageId = created.jsonPath().getString("villageId");
        String otherVillageId = village(member());
        assertThat(created.jsonPath().getList("scenery")).isEmpty();
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId).jsonPath().getList("scenery"))
                .isEmpty();
        assertThat(get(owner, VILLAGES + "/me").jsonPath().getList("scenery")).isEmpty();

        var moved = patch(owner, """
                {"scenery": [{"key": "fence", "placement": {"x": -8.2, "z": 0.6, "yaw": 0.4}}]}
                """);
        assertThat(moved.statusCode()).isEqualTo(200);
        assertScenery(moved, "fence", -8.2, 0.6, 0.4);
        reloadFromDatabase();
        assertScenery(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId), "fence", -8.2, 0.6, 0.4);

        patch(owner, """
                {"scenery": [{"key": "sign", "placement": {"x": 3, "z": -2, "yaw": -1.0}}]}
                """);
        patch(owner, """
                {"scenery": [{"key": "fence", "placement": {"x": 1, "z": 1, "yaw": 0}},
                             {"key": "fence", "placement": {"x": 5, "z": -5, "yaw": 1.5}}]}
                """);
        reloadFromDatabase();
        var visited = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId);
        assertThat(visited.jsonPath().getList("scenery.key")).containsExactly("fence", "sign");
        assertThat(visited.jsonPath().getDouble("scenery[0].placement.x")).isEqualTo(5.0);
        assertThat(visited.jsonPath().getDouble("scenery[0].placement.z")).isEqualTo(-5.0);
        assertThat(visited.jsonPath().getDouble("scenery[0].placement.yaw")).isEqualTo(1.5);
        assertThat(visited.jsonPath().getDouble("scenery[1].placement.x")).isEqualTo(3.0);
        assertThat(get(owner, VILLAGES + "/me").jsonPath().getList("scenery.key")).containsExactly("fence", "sign");
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + otherVillageId).jsonPath().getList("scenery"))
                .isEmpty();
    }

    @Test
    @DisplayName("잘못된 열쇠, 마을 밖 자리, 33개의 조각과 함께 보낸 잘못된 편집은 400이고 아무것도 바꾸지 않는다")
    void rejectsInvalidSceneryWithoutChangingAnything() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        String foreignLetterId = post(friend, letters(village(member())), letter("유나", comic(friend, "SUCCEEDED"),
                "dog", 0)).jsonPath().getString("letterId");
        patch(owner, """
                {"scenery": [{"key": "fence", "placement": {"x": -8.2, "z": 0.6, "yaw": 0.4}}]}
                """);

        for (String scenery : new String[] {
                "[{\"key\": \"Fence\", \"placement\": {\"x\": 0, \"z\": 0, \"yaw\": 0}}]",
                "[{\"key\": \"fir_1\", \"placement\": {\"x\": 0, \"z\": 0, \"yaw\": 0}}]",
                "[{\"key\": \"fence\", \"placement\": {\"x\": 36.5, \"z\": 0, \"yaw\": 0}}]",
                "[{\"key\": \"fence\", \"placement\": {\"x\": 0, \"z\": 0, \"yaw\": 3.2}}]",
                "[{\"key\": \"fence\"}]",
                "[null]",
                sceneryOf("piece-", 33)}) {
            assertError(patch(owner, "{\"main\": {\"kind\": \"tree\", \"look\": {}, \"yaw\": 0}, \"scenery\": %s}"
                    .formatted(scenery)), 400, "VALIDATION_ERROR");
        }
        assertError(patch(owner, """
                {"scenery": [{"key": "sign", "placement": {"x": 0, "z": 0, "yaw": 0}}],
                 "placements": [{"letterId": "%s", "placement": {"x": 0, "z": 0, "yaw": 0}}]}
                """.formatted(foreignLetterId)), 400, "SANTA_VILLAGE_LETTER_NOT_FOUND");
        assertError(patch(owner, """
                {"scenery": [{"key": "sign", "placement": {"x": 0, "z": 0, "yaw": 0}}],
                 "placements": [{"letterId": "%s", "placement": {"x": 99, "z": 0, "yaw": 0}}]}
                """.formatted(foreignLetterId)), 400, "VALIDATION_ERROR");

        var unchanged = get(owner, VILLAGES + "/me");
        assertThat(unchanged.jsonPath().getString("main.kind")).isEqualTo("teddy");
        assertScenery(unchanged, "fence", -8.2, 0.6, 0.4);
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId).jsonPath().getList("scenery.key"))
                .containsExactly("fence");
    }

    @Test
    @DisplayName("저장한 조각과 합쳐 서로 다른 조각이 33개가 되면 400이고 함께 보낸 편집도 바꾸지 않는다")
    void rejectsSceneryBeyondThirtyTwoDistinctPieces() {
        UUID owner = member();
        village(owner);
        assertThat(patch(owner, "{\"scenery\": %s}".formatted(sceneryOf("piece-", 31))).statusCode())
                .isEqualTo(200);
        assertThat(patch(owner, "{\"scenery\": %s}".formatted(sceneryOf("piece-", 32))).jsonPath()
                .getList("scenery")).hasSize(32);

        assertError(patch(owner, """
                {"main": {"kind": "tree", "look": {}, "yaw": 0},
                 "scenery": [{"key": "fence", "placement": {"x": 0, "z": 0, "yaw": 0}}]}
                """), 400, "VALIDATION_ERROR");

        var unchanged = get(owner, VILLAGES + "/me");
        assertThat(unchanged.jsonPath().getString("main.kind")).isEqualTo("teddy");
        assertThat(unchanged.jsonPath().getList("scenery.key")).hasSize(32).doesNotContain("fence");
    }

    @Test
    @DisplayName("편지함은 개봉 전에 만화 제목과 이미지 주소를 보내지 않고, 개봉 뒤에 만화를 연다")
    void mailboxOpensComicsOnlyAfterOpening() {
        UUID owner = member();
        String villageId = village(owner);
        UUID yuna = member();
        UUID comic = comic(yuna, "SUCCEEDED");
        String letterId = post(yuna, letters(villageId), letter("유나", comic, "snowman", 0))
                .jsonPath().getString("letterId");

        var sealed = get(owner, VILLAGES + "/me/letters");
        assertThat(sealed.statusCode()).isEqualTo(200);
        assertThat(sealed.jsonPath().getBoolean("opened")).isFalse();
        assertThat(sealed.jsonPath().getString("opensAt")).isEqualTo("2026-12-25T00:00:00+09:00");
        assertThat(sealed.jsonPath().getList("letters.letterId")).containsExactly(letterId);
        assertThat(sealed.jsonPath().getString("letters[0].senderName")).isEqualTo("유나");
        assertThat(sealed.jsonPath().getMap("letters[0]")).containsEntry("title", null);
        assertThat(sealed.jsonPath().getString("letters[0].kind")).isEqualTo("snowman");
        assertThat(sealed.jsonPath().getBoolean("letters[0].isNew")).isTrue();
        assertThat(sealed.jsonPath().getString("letters[0].comic")).isNull();
        assertThat(sealed.jsonPath().getString("letters[0].createdAt")).isNotBlank();
        verifyNoInteractions(images);

        CLOCK.set(AFTER_OPENING);
        when(images.forResponse()).thenReturn(images);
        when(images.createAccessUrl(imageKey(comic))).thenReturn(new ImageAccessUrl(
                URI.create("https://example.com/kept.png"), AFTER_OPENING.plusSeconds(900)));

        var opened = get(owner, VILLAGES + "/me/letters");
        assertThat(opened.jsonPath().getBoolean("opened")).isTrue();
        assertThat(opened.jsonPath().getString("letters[0].comic.imageUrl")).isEqualTo("https://example.com/kept.png");
        assertThat(opened.jsonPath().getString("letters[0].comic.imageUrlExpiresAt")).isEqualTo("2026-12-24T15:15:00Z");
        assertThat(opened.jsonPath().getString("letters[0].title")).isEqualTo("첫눈 오던 날");
    }

    @Test
    @DisplayName("개봉 뒤 이미지 주소 하나를 만들지 못해도 그 편지만 만화 없이 오고 나머지는 연다")
    void mailboxKeepsOtherComicsWhenOneImageUrlFails() {
        UUID owner = member();
        String villageId = village(owner);
        UUID yuna = member();
        UUID broken = comic(yuna, "SUCCEEDED");
        UUID kept = comic(yuna, "SUCCEEDED");
        CLOCK.set(DAY_BEFORE);
        String brokenLetter = post(yuna, letters(villageId), letter("유나", broken, "snowman", 0))
                .jsonPath().getString("letterId");
        CLOCK.set(BEFORE_OPENING);
        String keptLetter = post(yuna, letters(villageId), letter("유나", kept, "cat", 0))
                .jsonPath().getString("letterId");
        CLOCK.set(AFTER_OPENING);
        when(images.forResponse()).thenReturn(images);
        when(images.createAccessUrl(imageKey(broken))).thenThrow(new ImageStorageException("서명 실패"));
        when(images.createAccessUrl(imageKey(kept))).thenReturn(new ImageAccessUrl(
                URI.create("https://example.com/kept.png"), AFTER_OPENING.plusSeconds(900)));

        var mailbox = get(owner, VILLAGES + "/me/letters");

        assertThat(mailbox.statusCode()).isEqualTo(200);
        assertThat(mailbox.jsonPath().getList("letters.letterId")).containsExactly(keptLetter, brokenLetter);
        assertThat(mailbox.jsonPath().getString("letters[0].comic.imageUrl")).isEqualTo("https://example.com/kept.png");
        assertThat(mailbox.jsonPath().getString("letters[1].comic")).isNull();
        assertThat(mailbox.jsonPath().getString("letters[1].title")).isEqualTo("첫눈 오던 날");
    }

    @Test
    @DisplayName("친구가 일기를 지운 편지는 마을, 편지함, 조각 옮기기와 편지 수에서 보내지 않은 것처럼 빠진다")
    void hidesLettersWhoseDiaryWasDeleted() {
        UUID owner = member();
        String villageId = village(owner);
        UUID yuna = member();
        UUID minho = member();
        CLOCK.set(TWO_DAYS_BEFORE);
        String first = post(yuna, letters(villageId), letter("유나", comic(yuna, "SUCCEEDED"), "snowman", 0))
                .jsonPath().getString("letterId");
        UUID deleted = comic(minho, "SUCCEEDED");
        CLOCK.set(DAY_BEFORE);
        String deletedLetter = post(minho, letters(villageId), letter("민호", deleted, "cat", 0))
                .jsonPath().getString("letterId");
        CLOCK.set(BEFORE_OPENING);
        String last = post(yuna, letters(villageId), letter("유나", comic(yuna, "SUCCEEDED"), "dog", 0))
                .jsonPath().getString("letterId");
        deleteDiaryOf(deleted);

        var visited = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId);
        assertThat(visited.jsonPath().getList("pieces.letterId")).containsExactly(first, last);
        assertThat(visited.jsonPath().getList("pieces.senderName")).containsOnly("유나");
        assertThat(visited.jsonPath().getInt("letterCount")).isEqualTo(2);
        var mine = get(owner, VILLAGES + "/me");
        assertThat(mine.jsonPath().getList("pieces.letterId")).containsExactly(first, last);
        assertThat(mine.jsonPath().getInt("letterCount")).isEqualTo(2);
        var mailbox = get(owner, VILLAGES + "/me/letters");
        assertThat(mailbox.jsonPath().getList("letters.letterId")).containsExactly(last, first);
        assertThat(mailbox.jsonPath().getList("letters.senderName")).containsOnly("유나");
        assertError(patch(owner, """
                {"placements": [{"letterId": "%s", "placement": {"x": 0, "z": 0, "yaw": 0}}]}
                """.formatted(deletedLetter)), 400, "SANTA_VILLAGE_LETTER_NOT_FOUND");
    }

    @Test
    @DisplayName("300통이 찬 마을은 편지를 거절하고, 그중 일기를 지운 편지는 상한에 세지 않는다")
    void countsOnlyVisibleLettersTowardTheCap() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        seedLetters(villageId, member(), 300);

        assertError(post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0)), 409,
                "SANTA_VILLAGE_FULL");

        jdbc.update("""
                UPDATE diaries SET deleted_at = CURRENT_TIMESTAMP
                WHERE id = (SELECT diary_id FROM santa_village_letters WHERE village_id = ? LIMIT 1)
                """, UUID.fromString(villageId));
        assertThat(post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0))
                .statusCode()).isEqualTo(201);
    }

    @Test
    @DisplayName("주인이 차단했거나 주인을 차단한 회원은 편지를 보낼 수 없다")
    void rejectsLettersBetweenBlockedMembers() {
        UUID owner = member();
        String villageId = village(owner);
        UUID blockedByOwner = member();
        UUID blockingOwner = member();
        UUID friend = member();
        block(owner, blockedByOwner);
        block(blockingOwner, owner);

        var rejected = post(blockedByOwner, letters(villageId),
                letter("유나", comic(blockedByOwner, "SUCCEEDED"), "cat", 0));
        assertError(rejected, 403, "SANTA_VILLAGE_BLOCKED");
        assertThat(rejected.jsonPath().getString("detail")).isEqualTo("이 산타마을에는 편지를 보낼 수 없습니다.");
        assertError(post(blockingOwner, letters(villageId), letter("민호", comic(blockingOwner, "SUCCEEDED"), "cat",
                0)), 403, "SANTA_VILLAGE_BLOCKED");
        assertThat(post(friend, letters(villageId), letter("지수", comic(friend, "SUCCEEDED"), "cat", 0))
                .statusCode()).isEqualTo(201);
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId).jsonPath().getInt("letterCount"))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("같은 마을에 오늘 두 번째 편지는 409이고 편지 수가 늘지 않으며, 같은 생성 재전송과 다른 마을 편지는 받는다")
    void rejectsSecondLetterToTheSameVillageOnTheSameDay() {
        UUID owner = member();
        String villageId = village(owner);
        String otherVillageId = village(member());
        UUID friend = member();
        UUID first = comic(friend, "SUCCEEDED");
        assertThat(post(friend, letters(villageId), letter("유나", first, "cat", 0)).statusCode()).isEqualTo(201);

        var second = post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "dog", 0));
        assertError(second, 409, "SANTA_VILLAGE_DAILY_LETTER_LIMIT");
        assertThat(second.jsonPath().getString("detail"))
                .isEqualTo("같은 마을에는 하루에 한 통만 보낼 수 있어요. 내일 다시 보내 주세요.");
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId).jsonPath().getInt("letterCount"))
                .isEqualTo(1);

        assertThat(post(friend, letters(villageId), letter("유나", first, "cat", 0)).statusCode()).isEqualTo(200);
        assertThat(post(friend, letters(otherVillageId), letter("유나", comic(friend, "SUCCEEDED"), "dog", 0))
                .statusCode()).isEqualTo(201);
        assertThat(RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + villageId).jsonPath().getInt("letterCount"))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("오늘 보낼 수 있는지는 보내기 전 true, 보낸 뒤 false이고 한국 시간 자정이 지나거나 일기를 지우면 다시 true다")
    void tellsWhetherTheMemberCanSendToday() {
        UUID owner = member();
        String villageId = village(owner);
        String otherVillageId = village(member());
        UUID friend = member();

        assertThat(canSendToday(friend, villageId)).isTrue();
        post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0));
        assertThat(canSendToday(friend, villageId)).isFalse();
        assertThat(canSendToday(friend, otherVillageId)).isTrue();
        assertThat(canSendToday(member(), villageId)).isTrue();

        CLOCK.set(AFTER_OPENING);
        assertThat(canSendToday(friend, villageId)).isTrue();
        UUID nextDay = comic(friend, "SUCCEEDED");
        assertThat(post(friend, letters(villageId), letter("유나", nextDay, "dog", 0)).statusCode()).isEqualTo(201);
        assertThat(canSendToday(friend, villageId)).isFalse();
        deleteDiaryOf(nextDay);
        assertThat(canSendToday(friend, villageId)).isTrue();

        assertThat(RestAssuredMockMvc.given().get(allowance(villageId)).statusCode()).isEqualTo(401);
        assertError(get(friend, allowance(UUID.randomUUID().toString())), 404, "SANTA_VILLAGE_NOT_FOUND");
    }

    @Test
    @DisplayName("공유 미리보기는 주인 닉네임과 지우지 않은 편지 수를 담고 저장되지 않는다")
    void servesLinkPreview() throws Exception {
        UUID owner = member();
        String villageId = village(owner);
        String preview = PUBLIC_VILLAGES + villageId + "/preview";

        var empty = RestAssuredMockMvc.given().get(preview);
        assertThat(empty.statusCode()).isEqualTo(200);
        assertThat(empty.contentType()).isEqualTo("text/html;charset=UTF-8");
        assertThat(empty.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        String html = empty.asString();
        assertThat(html)
                .contains("<meta property=\"og:type\" content=\"website\">")
                .contains("<meta property=\"og:title\" content=\"" + nickname(owner) + "님이 편지를 기다리고 있어요\">")
                .contains("<meta property=\"og:description\" content=\"첫 편지를 쓰면 마을에 조각이 하나 놓여요\">")
                .contains("<meta property=\"og:url\" content=\"http://localhost:5173/village/" + villageId + "\">")
                .contains("<link rel=\"canonical\" href=\"http://localhost:5173/village/" + villageId + "\">")
                .contains("<meta property=\"og:image\" content=\""
                        + "http://localhost:5173/api/v1/public/santa-villages/preview-image\">");
        String script = html.substring(html.lastIndexOf("<script>") + "<script>".length(), html.lastIndexOf("</script>"));
        String hash = Base64.getEncoder().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(script.getBytes(StandardCharsets.UTF_8)));
        assertThat(script).contains("window.location.replace");
        assertThat(empty.header("Content-Security-Policy")).contains("script-src 'sha256-" + hash + "'");

        UUID friend = member();
        post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0));
        UUID minho = member();
        UUID deleted = comic(minho, "SUCCEEDED");
        post(minho, letters(villageId), letter("민호", deleted, "dog", 0));
        deleteDiaryOf(deleted);
        assertThat(RestAssuredMockMvc.given().get(preview).asString()).contains(
                "<meta property=\"og:description\" content=\"지금까지 1통이 도착했어요. 편지를 쓰면 마을에 조각이 하나 놓여요\">");

        var unknown = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + UUID.randomUUID() + "/preview");
        assertError(unknown, 404, "SANTA_VILLAGE_NOT_FOUND");
        assertThat(unknown.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
    }

    @Test
    @DisplayName("공유 미리보기 이미지는 1200x630 JPEG를 하루 동안 캐시하게 한다")
    void servesPreviewImage() throws Exception {
        var image = RestAssuredMockMvc.given().get(PUBLIC_VILLAGES + "preview-image");

        assertThat(image.statusCode()).isEqualTo(200);
        assertThat(image.contentType()).isEqualTo("image/jpeg");
        assertThat(image.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("max-age=86400, public");
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(image.asByteArray()));
        assertThat(decoded.getWidth()).isEqualTo(1200);
        assertThat(decoded.getHeight()).isEqualTo(630);
    }

    @Test
    @DisplayName("읽음 표시는 지금까지 온 편지를 모두 읽음으로 바꾼다")
    void marksAllLettersSeen() {
        UUID owner = member();
        String villageId = village(owner);
        UUID friend = member();
        UUID minho = member();
        post(friend, letters(villageId), letter("유나", comic(friend, "SUCCEEDED"), "cat", 0));
        post(minho, letters(villageId), letter("민호", comic(minho, "SUCCEEDED"), "dog", 0));

        var seen = RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(owner))
                .post(VILLAGES + "/me/letters/seen");
        assertThat(seen.statusCode()).isEqualTo(204);
        assertThat(get(owner, VILLAGES + "/me/letters").jsonPath().getList("letters.isNew")).containsExactly(false, false);
        assertError(RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(member()))
                .post(VILLAGES + "/me/letters/seen"), 404, "SANTA_VILLAGE_NOT_FOUND");
    }

    @Test
    @DisplayName("사진 올리기는 토큰이 없으면 401, JPEG가 아니거나 비었거나 8MB를 넘으면 400이다")
    void rejectsPhotoWithoutTokenOrInvalidContent() {
        UUID owner = member();

        assertThat(RestAssuredMockMvc.given().multiPart("photo", "village.jpg", JPEG, "image/jpeg")
                .post(PHOTOS).statusCode()).isEqualTo(401);
        assertError(photo(owner, "photo", "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII)), 400,
                "SANTA_VILLAGE_PHOTO_INVALID");
        assertError(photo(owner, "photo", new byte[0]), 400, "SANTA_VILLAGE_PHOTO_INVALID");
        assertError(photo(owner, "image", JPEG), 400, "SANTA_VILLAGE_PHOTO_INVALID");
        byte[] oversized = new byte[8 * 1024 * 1024 + 1];
        System.arraycopy(JPEG, 0, oversized, 0, JPEG.length);
        assertError(photo(owner, "photo", oversized), 400, "SANTA_VILLAGE_PHOTO_INVALID");
    }

    @Test
    @DisplayName("사진 저장소가 구성되지 않았으면 올바른 JPEG도 503으로 거절한다")
    void rejectsPhotoWhenStorageIsAbsent() {
        assertError(photo(member(), "photo", JPEG), 503, "SANTA_VILLAGE_PHOTO_UNAVAILABLE");
    }

    private MockMvcResponse photo(UUID actor, String partName, byte[] bytes) {
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(actor))
                .multiPart(partName, "village.jpg", bytes, "image/jpeg").post(PHOTOS);
    }

    private String village(UUID owner) {
        return post(owner, VILLAGES, TEDDY).jsonPath().getString("villageId");
    }

    private static String letters(String villageId) {
        return VILLAGES + "/" + villageId + "/letters";
    }

    private static String allowance(String villageId) {
        return VILLAGES + "/" + villageId + "/letter-allowance";
    }

    private boolean canSendToday(UUID actor, String villageId) {
        var response = get(actor, allowance(villageId));
        assertThat(response.statusCode()).isEqualTo(200);
        return response.jsonPath().getBoolean("canSendToday");
    }

    private static String letter(String senderName, UUID generationId, String kind, double yaw) {
        return """
                {"senderName": "%s", "generationId": "%s",
                 "piece": {"kind": "%s", "look": {"main": "#2f6d4f"}, "size": "LARGE",
                           "placement": {"x": -8, "z": -1.5, "yaw": %s}}}
                """.formatted(senderName, generationId, kind, yaw);
    }

    private MockMvcResponse post(UUID actor, String path, String body) {
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(actor))
                .contentType(ContentType.JSON).body(body).post(path);
    }

    private MockMvcResponse patch(UUID actor, String body) {
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(actor))
                .contentType(ContentType.JSON).body(body).patch(VILLAGES + "/me");
    }

    private MockMvcResponse get(UUID actor, String path) {
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, bearer(actor)).get(path);
    }

    private String bearer(UUID actor) {
        return "Bearer " + accessTokens.issue(actor, UUID.randomUUID(), Instant.now()).accessToken();
    }

    private static String sceneryOf(String keyPrefix, int count) {
        return IntStream.range(0, count)
                .mapToObj(index -> "{\"key\": \"%s%d\", \"placement\": {\"x\": 0, \"z\": 0, \"yaw\": 0}}"
                        .formatted(keyPrefix, index))
                .collect(Collectors.joining(", ", "[", "]"));
    }

    private static void assertScenery(MockMvcResponse response, String key, double x, double z, double yaw) {
        assertThat(response.jsonPath().getList("scenery.key")).containsExactly(key);
        assertThat(response.jsonPath().getDouble("scenery[0].placement.x")).isEqualTo(x);
        assertThat(response.jsonPath().getDouble("scenery[0].placement.z")).isEqualTo(z);
        assertThat(response.jsonPath().getDouble("scenery[0].placement.yaw")).isEqualTo(yaw);
    }

    // 테스트 트랜잭션 하나에서 요청이 이어지므로, 다음 요청이 DB에 저장된 값을 읽게 영속성 컨텍스트를 비운다.
    private void reloadFromDatabase() {
        entityManager.flush();
        entityManager.clear();
    }

    private static void assertError(MockMvcResponse response, int status, String code) {
        assertThat(response.statusCode()).isEqualTo(status);
        assertThat(response.jsonPath().getString("code")).isEqualTo(code);
    }

    private UUID member() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name, nickname, profile_image_code) VALUES (?, ?, ?, 1)",
                id, "테스트 회원", "산타" + id.toString().substring(0, 7));
        jdbc.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', ?)",
                id, "santa-" + id);
        return id;
    }

    private String nickname(UUID userId) {
        return jdbc.queryForObject("SELECT nickname FROM users WHERE id = ?", String.class, userId);
    }

    private UUID comic(UUID author, String status) {
        long promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '이미지', ?) RETURNING id
                """, Long.class, "references/test/" + UUID.randomUUID() + ".png");
        UUID diary = UUID.randomUUID();
        UUID generation = UUID.randomUUID();
        boolean succeeded = "SUCCEEDED".equals(status);
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("""
                INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                    status, title, image_object_key)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, generation, diary, promptId, UUID.randomUUID(), "a".repeat(64), status,
                succeeded ? "첫눈 오던 날" : null, succeeded ? imageKey(generation) : null);
        return generation;
    }

    private void deleteDiaryOf(UUID generation) {
        jdbc.update("""
                UPDATE diaries SET deleted_at = CURRENT_TIMESTAMP
                WHERE id = (SELECT diary_id FROM diary_generations WHERE id = ?)
                """, generation);
    }

    private void block(UUID blocker, UUID blocked) {
        jdbc.update("INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)",
                UUID.randomUUID(), blocker, blocked);
    }

    private void seedLetters(String villageId, UUID sender, int count) {
        long promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '이미지', ?) RETURNING id
                """, Long.class, "references/test/" + UUID.randomUUID() + ".png");
        jdbc.update("""
                WITH seed AS (
                    SELECT gen_random_uuid() AS diary_id, gen_random_uuid() AS generation_id
                    FROM generate_series(1, ?)
                ), seeded_diaries AS (
                    INSERT INTO diaries (id, user_id, diary_date, source_text)
                    SELECT diary_id, ?, CURRENT_DATE, '일기' FROM seed
                ), seeded_generations AS (
                    INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                        status, title, image_object_key)
                    SELECT generation_id, diary_id, ?, gen_random_uuid(), repeat('a', 64), 'SUCCEEDED', '첫눈',
                        'generated/santa-village-tests/' || generation_id || '.png'
                    FROM seed
                )
                INSERT INTO santa_village_letters (id, village_id, sender_user_id, sender_name, generation_id,
                    diary_id, piece_kind, piece_look, piece_size, x, z, yaw, created_at)
                SELECT gen_random_uuid(), ?, ?, '유나', generation_id, diary_id, 'CAT', '{}'::jsonb, 'SMALL', 0, 0, 0,
                    CURRENT_TIMESTAMP
                FROM seed
                """, count, sender, promptId, UUID.fromString(villageId), sender);
    }

    private static String imageKey(UUID generation) {
        return "generated/santa-village-tests/" + generation + ".png";
    }

    private static final class MutableClock extends Clock {
        private volatile Instant now = BEFORE_OPENING;

        void set(Instant instant) {
            now = instant;
        }

        // 운영의 serviceClock처럼 한국 시간대여야 하루 한 통 제한이 한국 시간 자정에 풀린다.
        @Override
        public ZoneId getZone() {
            return ZoneId.of("Asia/Seoul");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
