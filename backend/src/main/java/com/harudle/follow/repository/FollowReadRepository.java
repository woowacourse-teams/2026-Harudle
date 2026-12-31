package com.harudle.follow.repository;

import com.harudle.common.testdata.DevTestDataVisibility;
import com.harudle.follow.query.FollowCursor;
import com.harudle.follow.query.FollowDirection;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class FollowReadRepository {
    private static final String ACTIVE_MEMBER = """
            member.deleted_at IS NULL AND EXISTS (SELECT 1 FROM oauth_accounts WHERE user_id = member.id)
            """;
    private static final String VISIBLE_PROFILE = ACTIVE_MEMBER + """
              AND member.nickname IS NOT NULL AND member.profile_image_code IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM user_blocks block
                              WHERE (block.blocker_id = :viewerId AND block.blocked_id = member.id)
                                 OR (block.blocker_id = member.id AND block.blocked_id = :viewerId))
            """;
    private static final String SAME_DEV_PARTITION = """
              AND COALESCE(member.primary_email LIKE '%.loadtest.invalid', FALSE) =
            """ + DevTestDataVisibility.TEST_VIEWER_SQL;
    private static final String IS_FOLLOWING = """
            EXISTS (SELECT 1 FROM user_follows own
                    WHERE own.follower_id = :viewerId AND own.following_id = member.id)
            """;
    private static final String AFTER_CURSOR = """
              AND (relation.created_at, %s) < (:createdAt, :relatedId)
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final DevTestDataVisibility devVisibility;

    public FollowReadRepository(NamedParameterJdbcTemplate jdbc, DevTestDataVisibility devVisibility) {
        this.jdbc = jdbc;
        this.devVisibility = devVisibility;
    }

    public boolean isActiveMember(UUID viewerId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM users member"
                        + " WHERE member.id = :viewerId AND " + ACTIVE_MEMBER + ")",
                new MapSqlParameterSource("viewerId", viewerId), Boolean.class));
    }

    /** Absence means the viewer cannot open this profile. Otherwise the value is the viewer's follow status. */
    public @Nullable Boolean visibleProfileFollowStatus(UUID viewerId, UUID ownerId) {
        List<Boolean> found = jdbc.query("SELECT " + IS_FOLLOWING + " FROM users member"
                        + " WHERE member.id = :ownerId AND " + visibleProfile(),
                parameters(viewerId, ownerId), (row, number) -> row.getBoolean(1));
        return found.isEmpty() ? null : found.getFirst();
    }

    public long count(UUID viewerId, UUID ownerId, FollowDirection direction) {
        Long counted = jdbc.queryForObject("SELECT COUNT(*) " + relationQuery(direction),
                parameters(viewerId, ownerId), Long.class);
        return counted == null ? 0 : counted;
    }

    public List<FollowListRow> findAfter(UUID viewerId, UUID ownerId, FollowDirection direction,
            @Nullable FollowCursor cursor, int limit) {
        MapSqlParameterSource parameters = parameters(viewerId, ownerId).addValue("limit", limit);
        String relatedColumn = relatedColumn(direction);
        String sql = "SELECT member.id, relation.created_at, " + IS_FOLLOWING + " AS is_following "
                + relationQuery(direction);
        if (cursor != null) {
            sql += AFTER_CURSOR.formatted(relatedColumn);
            parameters.addValue("createdAt", cursor.createdAt().atOffset(ZoneOffset.UTC))
                    .addValue("relatedId", cursor.relatedUserId());
        }
        sql += " ORDER BY relation.created_at DESC, " + relatedColumn + " DESC LIMIT :limit";
        return jdbc.query(sql, parameters, (row, number) -> new FollowListRow(row.getObject("id", UUID.class),
                row.getObject("created_at", OffsetDateTime.class).toInstant(), row.getBoolean("is_following")));
    }

    private String relationQuery(FollowDirection direction) {
        String ownerColumn = direction == FollowDirection.FOLLOWERS ? "following_id" : "follower_id";
        return " FROM user_follows relation JOIN users member ON member.id = " + relatedColumn(direction)
                + " WHERE relation." + ownerColumn + " = :ownerId AND " + visibleProfile();
    }

    private static String relatedColumn(FollowDirection direction) {
        return direction == FollowDirection.FOLLOWERS ? "relation.follower_id" : "relation.following_id";
    }

    private String visibleProfile() {
        return devVisibility.enabled() ? VISIBLE_PROFILE + SAME_DEV_PARTITION : VISIBLE_PROFILE;
    }

    private static MapSqlParameterSource parameters(UUID viewerId, UUID ownerId) {
        return new MapSqlParameterSource("viewerId", viewerId).addValue("ownerId", ownerId);
    }

    public record FollowListRow(UUID id, Instant createdAt, boolean isFollowing) {
        public FollowCursor cursor() {
            return new FollowCursor(createdAt, id);
        }
    }
}
