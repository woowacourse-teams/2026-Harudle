package com.harudle.follow.service;

import com.harudle.auth.presentation.AuthenticationRequiredException;
import com.harudle.feed.service.FeedListService;
import com.harudle.feed.service.dto.FeedPageResult;
import com.harudle.follow.query.FollowDirection;
import com.harudle.follow.repository.FollowReadRepository;
import com.harudle.follow.repository.FollowReadRepository.FollowListRow;
import com.harudle.follow.service.exception.FollowTargetNotFoundException;
import com.harudle.profile.service.port.PublicProfileReader;
import com.harudle.profile.service.port.PublicProfileReader.Profile;
import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class FollowReadService {
    private final FollowReadRepository reads;
    private final PublicProfileReader profiles;
    private final FeedListService feeds;
    private final FollowCursorCodec cursors;

    FollowReadService(FollowReadRepository reads, PublicProfileReader profiles, FeedListService feeds,
            FollowCursorCodec cursors) {
        this.reads = reads;
        this.profiles = profiles;
        this.feeds = feeds;
        this.cursors = cursors;
    }

    public UserProfileResult profile(UUID viewerId, UUID ownerId) {
        boolean isFollowing = requireVisibleProfile(viewerId, ownerId);
        Profile profile = readProfile(ownerId);
        return new UserProfileResult(profile.id(), profile.nickname(), profile.profileImageUrl(),
                profile.profileImageUrlExpiresAt(), reads.count(viewerId, ownerId, FollowDirection.FOLLOWERS),
                reads.count(viewerId, ownerId, FollowDirection.FOLLOWING), isFollowing);
    }

    public FeedPageResult feeds(UUID viewerId, UUID ownerId, @Nullable String cursor, int size) {
        requireVisibleProfile(viewerId, ownerId);
        return feeds.getAuthorList(viewerId, readProfile(ownerId), cursor, size);
    }

    public FollowPageResult list(UUID viewerId, UUID ownerId, FollowDirection direction, @Nullable String cursor,
            int size) {
        requireVisibleProfile(viewerId, ownerId);
        if (size < 1 || size > 50) {
            throw new IllegalArgumentException("팔로우 목록 크기는 1~50이어야 합니다.");
        }
        var boundary = cursors.decode(ownerId, direction, cursor);
        List<FollowListRow> found = reads.findAfter(viewerId, ownerId, direction, boundary, size + 1);
        boolean hasNext = found.size() > size;
        List<FollowListRow> page = hasNext ? found.subList(0, size) : found;
        Set<UUID> pageIds = page.stream().map(FollowListRow::id).collect(Collectors.toSet());
        var pageProfiles = profiles.readAllWithDefaultImageFallback(pageIds);
        List<FollowMemberResult> items = page.stream()
                .map(row -> toMember(pageProfiles.get(row.id()), row.isFollowing())).toList();
        String nextCursor = hasNext ? cursors.encode(ownerId, direction, page.getLast().cursor()) : null;
        return new FollowPageResult(items, nextCursor, hasNext);
    }

    private boolean requireVisibleProfile(UUID viewerId, UUID ownerId) {
        if (!reads.isActiveMember(viewerId)) {
            throw new AuthenticationRequiredException();
        }
        Boolean isFollowing = reads.visibleProfileFollowStatus(viewerId, ownerId);
        if (isFollowing == null) {
            throw new FollowTargetNotFoundException();
        }
        return isFollowing;
    }

    private Profile readProfile(UUID ownerId) {
        Profile profile = profiles.readAllWithDefaultImageFallback(Set.of(ownerId)).get(ownerId);
        if (profile == null) {
            throw new FollowTargetNotFoundException();
        }
        return profile;
    }

    private static FollowMemberResult toMember(@Nullable Profile profile, boolean isFollowing) {
        if (profile == null) {
            throw new FollowTargetNotFoundException();
        }
        return new FollowMemberResult(profile.id(), profile.nickname(), profile.profileImageUrl(),
                profile.profileImageUrlExpiresAt(), isFollowing);
    }

    public record UserProfileResult(UUID id, String nickname, URI profileImageUrl,
                                    @Nullable Instant profileImageUrlExpiresAt,
                                    long followerCount, long followingCount, boolean isFollowing) {
    }

    public record FollowMemberResult(UUID id, String nickname, URI profileImageUrl,
                                     @Nullable Instant profileImageUrlExpiresAt, boolean isFollowing) {
    }

    public record FollowPageResult(List<FollowMemberResult> items, @Nullable String nextCursor, boolean hasNext) {
    }
}
