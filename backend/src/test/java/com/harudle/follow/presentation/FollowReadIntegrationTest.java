package com.harudle.follow.presentation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.harudle.auth.application.AccessTokenService;
import com.harudle.auth.application.ProfileImageStorageException;
import com.harudle.auth.infrastructure.S3ProfileImageStorage;
import com.harudle.common.testdata.DevTestDataVisibility;
import com.harudle.follow.query.FollowDirection;
import com.harudle.follow.repository.FollowReadRepository;
import com.harudle.generation.diary.service.port.ImageUrlProvider;
import com.harudle.generation.diary.service.port.dto.ImageAccessUrl;
import com.harudle.support.MockMvcIntegrationTest;
import io.restassured.module.mockmvc.RestAssuredMockMvc;
import io.restassured.module.mockmvc.response.MockMvcResponse;
import java.net.URI;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Testcontainers;

@MockMvcIntegrationTest
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class FollowReadIntegrationTest {
    private static final String USERS = "/api/v1/users/";
    private static final String DEFAULT_PROFILE_IMAGE = "https://www.harudle.com/profile-images/v1/1.png";
    private static final Instant CREATED = Instant.parse("2026-12-03T00:00:00.123456Z");
    private static final Instant NEWER = CREATED.plusSeconds(1);

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private NamedParameterJdbcTemplate namedJdbc;
    @Autowired private AccessTokenService accessTokens;
    @MockitoBean private ImageUrlProvider images;
    @MockitoBean private S3ProfileImageStorage profileImages;

    @BeforeEach
    void useMvc() {
        RestAssuredMockMvc.mockMvc(mvc);
    }

    @Test
    @DisplayName("사진 서명 실패 시 프로필과 팔로우 목록은 기본 이미지를 반환하고 집계와 페이지를 유지한다")
    void fallsBackWithoutDroppingProfileOrFollowerPage() {
        UUID viewer = member();
        UUID owner = member();
        UUID newest = member();
        follow(viewer, owner, CREATED);
        follow(newest, owner, NEWER);
        failProfileImageSigning(owner);
        failProfileImageSigning(newest);

        var summary = get(viewer, owner, "profile");
        assertThat(summary.statusCode()).isEqualTo(200);
        assertThat(summary.jsonPath().getMap("")).containsEntry("profileImageUrl", DEFAULT_PROFILE_IMAGE)
                .containsEntry("profileImageUrlExpiresAt", null);
        assertThat(summary.jsonPath().getLong("followerCount")).isEqualTo(2);

        var first = get(viewer, owner, "followers?size=1");
        assertThat(first.statusCode()).isEqualTo(200);
        assertThat(first.jsonPath().getMap("items[0]")).containsEntry("id", newest.toString())
                .containsEntry("profileImageUrl", DEFAULT_PROFILE_IMAGE)
                .containsEntry("profileImageUrlExpiresAt", null);
        assertThat(first.jsonPath().getBoolean("hasNext")).isTrue();
        String cursor = first.jsonPath().getString("nextCursor");
        assertThat(cursor).isNotBlank();

        var last = get(viewer, owner, "followers?size=1&cursor=" + cursor);
        assertThat(last.statusCode()).isEqualTo(200);
        assertThat(last.jsonPath().<String>getList("items.id")).containsExactly(viewer.toString());
        assertThat(last.jsonPath().getBoolean("hasNext")).isFalse();
    }

    @AfterEach
    void resetMvc() {
        RestAssuredMockMvc.reset();
    }

    @Test
    @DisplayName("팔로워 수와 목록은 차단, 탈퇴, 미배정 프로필을 제외하고 같은 범위를 보여준다")
    void countsOnlyVisiblePeopleAndPaginatesEqualTimestamps() {
        UUID viewer = member();
        UUID owner = member();
        UUID first = member();
        UUID second = member();
        UUID blockedByViewer = member();
        UUID viewerBlockedBy = member();
        UUID deleted = member();
        UUID unassigned = member(null, false);
        follow(viewer, owner, CREATED);
        follow(viewer, first, CREATED);
        follow(first, owner, CREATED);
        follow(second, owner, CREATED);
        follow(owner, first, CREATED);
        follow(blockedByViewer, owner, NEWER);
        follow(viewerBlockedBy, owner, NEWER);
        follow(deleted, owner, NEWER);
        follow(unassigned, owner, NEWER);
        block(viewer, blockedByViewer);
        block(viewerBlockedBy, viewer);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", deleted);

        var summary = get(viewer, owner, "profile");
        assertThat(summary.statusCode()).isEqualTo(200);
        assertThat(summary.header(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        assertThat(summary.jsonPath().getMap("")).containsOnlyKeys("id", "nickname", "profileImageUrl",
                "profileImageUrlExpiresAt", "followerCount", "followingCount", "isFollowing");
        assertThat(summary.jsonPath().getLong("followerCount")).isEqualTo(3);
        assertThat(summary.jsonPath().getLong("followingCount")).isEqualTo(1);
        assertThat(summary.jsonPath().getBoolean("isFollowing")).isTrue();

        var page = get(viewer, owner, "followers?size=1");
        assertThat(page.statusCode()).isEqualTo(200);
        assertThat(page.jsonPath().getBoolean("hasNext")).isTrue();
        String cursor = page.jsonPath().getString("nextCursor");
        var remaining = get(viewer, owner, "followers?size=2&cursor=" + cursor);
        assertThat(remaining.statusCode()).isEqualTo(200);
        assertThat(remaining.jsonPath().getBoolean("hasNext")).isFalse();
        assertThat(remaining.jsonPath().getString("nextCursor")).isNull();
        assertThat(remaining.jsonPath().<String>getList("items.id"))
                .doesNotContain(page.jsonPath().getString("items[0].id"));

        var all = get(viewer, owner, "followers");
        assertThat(all.jsonPath().<String>getList("items.id"))
                .containsExactlyInAnyOrder(viewer.toString(), first.toString(), second.toString());
        assertThat(all.jsonPath().<String>getList("items.findAll { it.isFollowing }.id"))
                .containsExactly(first.toString());
        assertThat(get(viewer, owner, "following").jsonPath().<String>getList("items.id"))
                .containsExactly(first.toString());
        assertInvalidCursor(get(viewer, owner, "following?cursor=" + cursor));
        assertInvalidCursor(get(viewer, first, "followers?cursor=" + cursor));
    }

    @Test
    @DisplayName("로그인하지 않았거나 게스트 토큰이면 회원 조회를 거절한다")
    void rejectsAnonymousAndGuestProfileReads() {
        UUID owner = member();
        UUID guest = user(null, false);
        for (String resource : new String[]{"profile", "feeds", "followers", "following"}) {
            assertThat(RestAssuredMockMvc.given().get(USERS + owner + "/" + resource).statusCode()).isEqualTo(401);
            assertThat(get(guest, owner, resource).statusCode()).isEqualTo(401);
        }
    }

    @Test
    @DisplayName("차단 관계나 없는 공개 프로필은 네 조회 경로에서 같은 404를 반환한다")
    void hidesInaccessibleOwnersUniformly() {
        UUID viewer = member();
        UUID blocked = member();
        UUID blocker = member();
        UUID unassigned = member(null, false);
        UUID deleted = member();
        block(viewer, blocked);
        block(blocker, viewer);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", deleted);
        for (UUID owner : new UUID[]{blocked, blocker, deleted, unassigned, UUID.randomUUID()}) {
            for (String resource : new String[]{"profile", "feeds", "followers", "following"}) {
                var result = get(viewer, owner, resource);
                assertThat(result.statusCode()).isEqualTo(404);
                assertThat(result.jsonPath().getString("code")).isEqualTo("FOLLOW_TARGET_NOT_FOUND");
            }
        }
        var invalidSize = get(viewer, viewer, "followers?size=51");
        assertThat(invalidSize.statusCode()).isEqualTo(400);
        assertThat(invalidSize.jsonPath().getString("code")).isEqualTo("VALIDATION_ERROR");
        assertThat(get(viewer, viewer, "followers?cursor=invalid").statusCode()).isEqualTo(400);
    }

    @Test
    @DisplayName("dev 팔로우 목록과 수, 상대 프로필 조회는 동일 계정군으로 한정한다")
    void filtersDevTestAccountsInStatsAndRelationshipPages() {
        UUID viewer = member();
        UUID owner = member();
        UUID testMember = member("member@profile-test.loadtest.invalid", true);
        follow(testMember, owner, NEWER);
        follow(viewer, owner, CREATED);
        var reads = new FollowReadRepository(namedJdbc, new DevTestDataVisibility("dev"));

        assertThat(reads.visibleProfileFollowStatus(viewer, testMember)).isNull();
        assertThat(reads.visibleProfileFollowStatus(testMember, owner)).isNull();
        assertThat(reads.count(viewer, owner, FollowDirection.FOLLOWERS)).isEqualTo(1);
        assertThat(reads.findAfter(viewer, owner, FollowDirection.FOLLOWERS, null, 1))
                .singleElement().satisfies(row -> assertThat(row.id()).isEqualTo(viewer));
    }

    @Test
    @DisplayName("특정 작성자의 보이는 피드만 최신순으로 반환하고 다른 작성자의 커서를 거절한다")
    void pagesOnlyVisibleAuthorFeeds() {
        UUID viewer = member();
        UUID owner = member();
        UUID other = member();
        failProfileImageSigning(owner);
        when(images.forFeedRead()).thenReturn(images);
        when(images.createAccessUrl(anyString())).thenReturn(new ImageAccessUrl(
                URI.create("https://example.com/diary.png"), NEWER.plusSeconds(60)));
        long categoryId = jdbc.queryForObject("SELECT id FROM categories WHERE name = '일상'", Long.class);
        long promptId = jdbc.queryForObject("""
                INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key)
                VALUES ('스토리보드', '이미지', ?) RETURNING id
                """, Long.class, "references/test/" + UUID.randomUUID() + ".png");
        UUID first = feed(owner, promptId, categoryId, CREATED);
        UUID second = feed(owner, promptId, categoryId, CREATED);
        UUID hidden = feed(owner, promptId, categoryId, NEWER);
        UUID deleted = feed(owner, promptId, categoryId, NEWER);
        feed(other, promptId, categoryId, NEWER);
        jdbc.update("""
                INSERT INTO moderation_states (target_type, target_id, restricted, version, reason, changed_at)
                VALUES ('FEED', ?, TRUE, 1, '테스트', CURRENT_TIMESTAMP)
                """, hidden);
        jdbc.update("UPDATE feeds SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", deleted);

        var page = get(viewer, owner, "feeds?size=1");
        assertThat(page.statusCode()).isEqualTo(200);
        assertThat(page.jsonPath().getMap("items[0].author")).containsEntry("id", owner.toString())
                .containsEntry("profileImageUrl", DEFAULT_PROFILE_IMAGE)
                .containsEntry("profileImageUrlExpiresAt", null);
        assertThat(page.jsonPath().getBoolean("hasNext")).isTrue();
        String cursor = page.jsonPath().getString("nextCursor");
        var last = get(viewer, owner, "feeds?size=1&cursor=" + cursor);
        assertThat(last.statusCode()).isEqualTo(200);
        assertThat(last.jsonPath().getBoolean("hasNext")).isFalse();
        assertThat(new String[]{page.jsonPath().getString("items[0].id"), last.jsonPath().getString("items[0].id")})
                .containsExactlyInAnyOrder(first.toString(), second.toString());
        assertInvalidCursor(get(viewer, other, "feeds?cursor=" + cursor));
        assertInvalidCursor(RestAssuredMockMvc.given().get("/api/v1/feeds?cursor=" + cursor));
    }

    private MockMvcResponse get(UUID actor, UUID target, String resource) {
        String token = accessTokens.issue(actor, UUID.randomUUID(), Instant.now()).accessToken();
        return RestAssuredMockMvc.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .get(USERS + target + "/" + resource);
    }

    private static void assertInvalidCursor(MockMvcResponse result) {
        assertThat(result.statusCode()).isEqualTo(400);
        assertThat(result.jsonPath().getString("code")).isEqualTo("INVALID_CURSOR");
    }

    private UUID member() {
        return member(null, true);
    }

    private UUID member(String email, boolean profileAssigned) {
        UUID id = user(email, profileAssigned);
        jdbc.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', ?)",
                id, "follow-" + id);
        return id;
    }

    private UUID user(String email, boolean profileAssigned) {
        UUID id = UUID.randomUUID();
        String nickname = profileAssigned ? "팔로우" + id.toString().substring(0, 7) : null;
        jdbc.update("INSERT INTO users (id, primary_email, name, nickname, profile_image_code) VALUES (?, ?, ?, ?, ?)",
                id, email, "테스트 회원", nickname, profileAssigned ? 1 : null);
        return id;
    }

    private void follow(UUID follower, UUID following, Instant time) {
        jdbc.update("INSERT INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)",
                follower, following, Timestamp.from(time));
    }

    private void failProfileImageSigning(UUID id) {
        String key = "harudle/profile-images/dev/" + id + "/" + UUID.randomUUID() + ".webp";
        jdbc.update("UPDATE users SET profile_image_object_key = ? WHERE id = ?", key, id);
        when(profileImages.createAccessUrl(key))
                .thenThrow(new ProfileImageStorageException("서명 실패", key, null));
    }

    private void block(UUID blocker, UUID blocked) {
        jdbc.update("INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)",
                UUID.randomUUID(), blocker, blocked);
    }

    private UUID feed(UUID author, long promptId, long categoryId, Instant publishedAt) {
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("""
                INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint,
                    status, title, image_object_key)
                VALUES (?, ?, ?, ?, ?, 'SUCCEEDED', '공유 제목', ?)
                """, UUID.randomUUID(), diary, promptId, UUID.randomUUID(), "a".repeat(64),
                "generated/follow-tests/" + feed + ".png");
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id, published_at) VALUES (?, ?, ?, ?)",
                feed, diary, categoryId, Timestamp.from(publishedAt));
        return feed;
    }
}
