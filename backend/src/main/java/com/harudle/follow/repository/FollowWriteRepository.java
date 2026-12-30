package com.harudle.follow.repository;

import com.harudle.follow.service.port.FollowRelationshipRemover;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class FollowWriteRepository implements FollowRelationshipRemover {
    private static final String LOCK_ACTIVE_MEMBERS = """
            SELECT u.id, (u.nickname IS NOT NULL AND u.profile_image_code IS NOT NULL) AS profile_assigned,
                   COALESCE(u.primary_email LIKE '%.loadtest.invalid', FALSE) AS dev_test_account
            FROM users u
            WHERE u.id IN (:memberIds) AND u.deleted_at IS NULL
              AND EXISTS (SELECT 1 FROM oauth_accounts a WHERE a.user_id = u.id)
            ORDER BY u.id FOR KEY SHARE OF u
            """;
    private static final String INSERT = """
            INSERT INTO user_follows (follower_id, following_id, created_at, event_id)
            VALUES (:followerId, :followingId, :createdAt, :eventId)
            ON CONFLICT (follower_id, following_id) DO NOTHING
            """;
    private static final String DELETE_DIRECTION = """
            DELETE FROM user_follows WHERE follower_id = :followerId AND following_id = :followingId
            """;
    private static final String DELETE_BOTH_DIRECTIONS = """
            DELETE FROM user_follows
            WHERE (follower_id = :first AND following_id = :second)
               OR (follower_id = :second AND following_id = :first)
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public FollowWriteRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<UUID, ActiveMember> lockActiveMembers(List<UUID> memberIds) {
        return jdbc.query(LOCK_ACTIVE_MEMBERS, Map.of("memberIds", memberIds), (row, index) -> new ActiveMember(
                        row.getObject("id", UUID.class), row.getBoolean("profile_assigned"),
                        row.getBoolean("dev_test_account")))
                .stream().collect(Collectors.toUnmodifiableMap(ActiveMember::id, Function.identity()));
    }

    public boolean insert(UUID followerId, UUID followingId, Instant createdAt, UUID eventId) {
        return jdbc.update(INSERT, Map.of("followerId", followerId, "followingId", followingId,
                "createdAt", OffsetDateTime.ofInstant(createdAt, ZoneOffset.UTC), "eventId", eventId)) == 1;
    }

    public void remove(UUID followerId, UUID followingId) {
        jdbc.update(DELETE_DIRECTION, Map.of("followerId", followerId, "followingId", followingId));
    }

    @Override
    public void removeBetween(UUID first, UUID second) {
        jdbc.update(DELETE_BOTH_DIRECTIONS, Map.of("first", first, "second", second));
    }

    public record ActiveMember(UUID id, boolean profileAssigned, boolean devTestAccount) {}
}
