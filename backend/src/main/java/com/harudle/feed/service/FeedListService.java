package com.harudle.feed.service;

import com.harudle.category.service.port.CategoryReader;
import com.harudle.feed.query.FeedCursor;
import com.harudle.feed.query.FeedSort;
import com.harudle.feed.repository.FeedListRepository;
import com.harudle.feed.repository.FeedSnapshot;
import com.harudle.feed.service.dto.FeedPageResult;
import com.harudle.feed.service.dto.FeedResult;
import com.harudle.profile.service.port.PublicProfileReader;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class FeedListService {
    private final FeedListRepository feeds;
    private final FeedCollaborators collaborators;
    private final FeedCursorCodec cursors;

    public FeedListService(FeedListRepository feeds, FeedCollaborators collaborators, FeedCursorCodec cursors) {
        this.feeds = feeds;
        this.collaborators = collaborators;
        this.cursors = cursors;
    }

    public FeedPageResult getList(
            @Nullable UUID viewerId, FeedSort sort, @Nullable Long categoryId, @Nullable String cursor, int size
    ) {
        Objects.requireNonNull(sort);
        if (size < 1 || size > 50 || (categoryId != null && categoryId <= 0)) {
            throw new IllegalArgumentException("목록 조회 조건이 올바르지 않습니다.");
        }
        FeedCursor boundary = cursors.decode(cursor, sort, categoryId);
        Map<Long, CategoryReader.Category> categories = new HashMap<>();
        if (categoryId != null) {
            categories.put(categoryId, collaborators.categories().get(categoryId));
        }
        var candidates = new ArrayList<FeedSnapshot>(size + 1);
        Map<UUID, PublicProfileReader.Profile> profiles = new HashMap<>();
        Set<UUID> resolvedAuthors = new HashSet<>();
        Set<UUID> scannedFeeds = new HashSet<>();
        while (candidates.size() <= size) {
            List<FeedSnapshot> batch = feeds.findAfter(sort, categoryId, boundary, size + 1, viewerId);
            if (batch.isEmpty()) {
                break;
            }
            Set<UUID> authors = batch.stream().map(FeedSnapshot::authorId)
                    .filter(author -> !resolvedAuthors.contains(author)).collect(Collectors.toSet());
            if (!authors.isEmpty()) {
                profiles.putAll(collaborators.profiles().readAll(authors));
                resolvedAuthors.addAll(authors);
            }
            for (FeedSnapshot feed : batch) {
                if (scannedFeeds.add(feed.id()) && profiles.containsKey(feed.authorId())) {
                    candidates.add(feed);
                    if (candidates.size() > size) {
                        break;
                    }
                }
            }
            if (candidates.size() > size || batch.size() < size + 1) {
                break;
            }
            // 조회 중 프로필이 사라진 항목은 건너뛰고, 읽은 DB 경계 뒤에서 페이지를 보충한다.
            boundary = FeedCursor.after(sort, categoryId, batch.getLast());
        }
        boolean hasNext = candidates.size() > size;
        List<FeedSnapshot> page = candidates.subList(0, Math.min(size, candidates.size()));
        String nextCursor = hasNext ? cursors.encode(FeedCursor.after(sort, categoryId, page.getLast())) : null;
        return toPage(viewerId, page, profiles, categories, nextCursor);
    }

    public FeedPageResult getAuthorList(UUID viewerId, PublicProfileReader.Profile author, @Nullable String cursor,
            int size) {
        if (size < 1 || size > 50) {
            throw new IllegalArgumentException("목록 조회 조건이 올바르지 않습니다.");
        }
        FeedCursor boundary = cursors.decodeAuthor(cursor, author.id());
        List<FeedSnapshot> candidates = feeds.findAuthorAfter(author.id(), boundary, size + 1, viewerId);
        boolean hasNext = candidates.size() > size;
        List<FeedSnapshot> page = candidates.subList(0, Math.min(size, candidates.size()));
        String nextCursor = hasNext ? cursors.encode(FeedCursor.afterAuthor(author.id(), page.getLast())) : null;
        return toPage(viewerId, page, Map.of(author.id(), author), new HashMap<>(), nextCursor);
    }

    private FeedPageResult toPage(@Nullable UUID viewerId, List<FeedSnapshot> page,
            Map<UUID, PublicProfileReader.Profile> profiles, Map<Long, CategoryReader.Category> categories,
            @Nullable String nextCursor) {
        Set<UUID> feedIds = page.stream().map(FeedSnapshot::id).collect(Collectors.toSet());
        Set<UUID> liked = viewerId == null || page.isEmpty() ? Set.of()
                : collaborators.likes().findLikedFeedIds(viewerId, feedIds);
        List<FeedResult> items = page.stream().map(feed -> new FeedResult(
                feed.id(), profiles.get(feed.authorId()),
                categories.computeIfAbsent(feed.categoryId(), id -> collaborators.categories().get(id)),
                feed.imageObjectKey(), feed.publishedAt(), feed.likeCount(), feed.commentCount(),
                liked.contains(feed.id()), feed.authorId().equals(viewerId)
        )).toList();
        return new FeedPageResult(items, nextCursor, nextCursor != null);
    }

    /** 피드 ID들 중 이 사람에게 보여도 되는 것. 기준은 getByIds와 같다. 검색이 글을 밖으로 보내기 전에 거를 때 쓴다. */
    public Set<UUID> visibleIds(@Nullable UUID viewerId, Collection<UUID> feedIds) {
        List<FeedSnapshot> visible = feeds.findVisibleByIds(feedIds, viewerId);
        Set<UUID> authors = visible.stream().map(FeedSnapshot::authorId).collect(Collectors.toSet());
        Map<UUID, PublicProfileReader.Profile> profiles = authors.isEmpty() ? Map.of()
                : collaborators.profiles().readAll(authors);
        return visible.stream().filter(feed -> profiles.containsKey(feed.authorId()))
                .map(FeedSnapshot::id).collect(Collectors.toSet());
    }

    /** 검색이 정한 순서대로, 이 사람에게 보여도 되는 피드만 최대 size개 돌려준다. 다음 페이지는 없다. */
    public FeedPageResult getByIds(@Nullable UUID viewerId, List<UUID> orderedFeedIds, int size) {
        if (size < 1 || size > 50) {
            throw new IllegalArgumentException("목록 조회 조건이 올바르지 않습니다.");
        }
        Map<UUID, FeedSnapshot> visible = feeds.findVisibleByIds(orderedFeedIds, viewerId).stream()
                .collect(Collectors.toMap(FeedSnapshot::id, feed -> feed));
        List<FeedSnapshot> candidates = orderedFeedIds.stream().distinct()
                .map(visible::get).filter(Objects::nonNull).toList();
        Set<UUID> authors = candidates.stream().map(FeedSnapshot::authorId).collect(Collectors.toSet());
        Map<UUID, PublicProfileReader.Profile> profiles = authors.isEmpty() ? Map.of()
                : collaborators.profiles().readAll(authors);
        List<FeedSnapshot> page = candidates.stream()
                .filter(feed -> profiles.containsKey(feed.authorId())).limit(size).toList();
        Set<UUID> feedIds = page.stream().map(FeedSnapshot::id).collect(Collectors.toSet());
        Set<UUID> liked = viewerId == null || page.isEmpty() ? Set.of()
                : collaborators.likes().findLikedFeedIds(viewerId, feedIds);
        Map<Long, CategoryReader.Category> categories = new HashMap<>();
        List<FeedResult> items = page.stream().map(feed -> new FeedResult(
                feed.id(), profiles.get(feed.authorId()),
                categories.computeIfAbsent(feed.categoryId(), id -> collaborators.categories().get(id)),
                feed.imageObjectKey(), feed.publishedAt(), feed.likeCount(), feed.commentCount(),
                liked.contains(feed.id()), feed.authorId().equals(viewerId)
        )).toList();
        return new FeedPageResult(items, null, false);
    }
}
