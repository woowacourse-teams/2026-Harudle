package com.harudle.feed.service;

import com.harudle.auth.presentation.AuthenticationRequiredException;
import com.harudle.common.persistence.DeadlockRetryingTransactions;
import com.harudle.feed.repository.FeedLikeRepository;
import com.harudle.feed.service.dto.FeedLikeResult;
import com.harudle.feed.service.port.FeedInteractionPort;
import com.harudle.feed.service.port.FeedInteractionPort.CounterChange;
import com.harudle.feed.service.port.FeedInteractionPort.CounterKind;
import com.harudle.feed.service.port.FeedInteractionPort.Counts;
import com.harudle.feed.service.port.FeedInteractionPort.Target;
import com.harudle.notification.service.port.InAppNotificationRecorder;
import com.harudle.notification.service.port.InAppNotificationRecorder.Interaction;
import com.harudle.notification.service.port.InAppNotificationRecorder.Result;
import com.harudle.notification.service.port.InAppNotificationRecorder.Type;
import com.harudle.push.service.port.ReactionPushOutbox;
import com.harudle.push.service.port.ReactionPushOutbox.LikeDigestRequest;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;

@Service
public class FeedLikeService {

    private final FeedInteractionPort feedInteractionPort;
    private final FeedLikeRepository feedLikeRepository;
    private final InAppNotificationRecorder notificationRecorder;
    private final ReactionPushOutbox pushOutbox;
    private final DeadlockRetryingTransactions transactions;
    private final Clock clock;

    public FeedLikeService(
            FeedInteractionPort feedInteractionPort,
            FeedLikeRepository feedLikeRepository,
            InAppNotificationRecorder notificationRecorder,
            ReactionPushOutbox pushOutbox,
            DeadlockRetryingTransactions transactions,
            @Qualifier("serviceClock") Clock clock
    ) {
        this.feedInteractionPort = Objects.requireNonNull(feedInteractionPort);
        this.feedLikeRepository = Objects.requireNonNull(feedLikeRepository);
        this.notificationRecorder = Objects.requireNonNull(notificationRecorder);
        this.pushOutbox = Objects.requireNonNull(pushOutbox);
        this.transactions = Objects.requireNonNull(transactions);
        this.clock = Objects.requireNonNull(clock);
    }

    /** 교착 상태로 중단되면 READ COMMITTED 트랜잭션 전체를 다시 실행한다. */
    public FeedLikeResult like(UUID userId, UUID feedId) {
        return transactions.execute(Isolation.READ_COMMITTED, () -> likeInTransaction(userId, feedId));
    }

    /** 교착 상태로 중단되면 READ COMMITTED 트랜잭션 전체를 다시 실행한다. */
    public FeedLikeResult unlike(UUID userId, UUID feedId) {
        return transactions.execute(Isolation.READ_COMMITTED, () -> unlikeInTransaction(userId, feedId));
    }

    private FeedLikeResult likeInTransaction(UUID userId, UUID feedId) {
        validateMember(userId, feedId);
        Target target = feedInteractionPort.lockActiveForInteraction(feedId, userId);
        UUID likeId = UUID.randomUUID();
        Instant now = clock.instant();
        if (!feedLikeRepository.add(likeId, feedId, userId, now)) {
            return new FeedLikeResult(true, target.counts().likeCount());
        }
        Counts counts = feedInteractionPort.adjustCounter(feedId, CounterKind.LIKE, CounterChange.ADDED);
        Result recorded = notificationRecorder.record(
                new Interaction(likeId, Type.LIKE, feedId, userId, target.authorId(), now));
        if (recorded == Result.CREATED) {
            // 좋아요 시각은 피드 잠금 뒤에 정하므로 앞 묶음에 흡수된 좋아요가 다음 묶음의 시작보다 늦지 않다.
            pushOutbox.scheduleLikeDigest(new LikeDigestRequest(feedId, target.authorId(), now));
        }
        return new FeedLikeResult(true, counts.likeCount());
    }

    private FeedLikeResult unlikeInTransaction(UUID userId, UUID feedId) {
        validateMember(userId, feedId);
        Target target = feedInteractionPort.lockActiveForInteraction(feedId, userId);
        if (!feedLikeRepository.remove(feedId, userId)) {
            return new FeedLikeResult(false, target.counts().likeCount());
        }
        Counts counts = feedInteractionPort.adjustCounter(feedId, CounterKind.LIKE, CounterChange.REMOVED);
        return new FeedLikeResult(false, counts.likeCount());
    }

    private void validateMember(UUID userId, UUID feedId) {
        Objects.requireNonNull(feedId, "피드 ID는 필수입니다.");
        if (userId == null || !feedLikeRepository.isActiveMember(userId)) {
            throw new AuthenticationRequiredException();
        }
    }
}
