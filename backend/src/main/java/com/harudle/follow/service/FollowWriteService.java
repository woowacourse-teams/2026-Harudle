package com.harudle.follow.service;

import com.harudle.auth.domain.exception.PublicProfileNotAssignedException;
import com.harudle.auth.presentation.AuthenticationRequiredException;
import com.harudle.block.service.BlockInteractionPolicy;
import com.harudle.common.persistence.PostgresTransactionLockTimeout;
import com.harudle.common.testdata.DevTestDataVisibility;
import com.harudle.follow.repository.FollowWriteRepository;
import com.harudle.follow.repository.FollowWriteRepository.ActiveMember;
import com.harudle.follow.service.exception.FollowTargetNotFoundException;
import com.harudle.follow.service.exception.InvalidFollowException;
import com.harudle.push.service.port.FollowPushOutbox;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class FollowWriteService {
    private final FollowWriteRepository repository;
    private final FollowPushOutbox pushOutbox;
    private final BlockInteractionPolicy blocks;
    private final PostgresTransactionLockTimeout lockTimeout;
    private final DevTestDataVisibility testDataVisibility;
    private final Clock clock;

    public FollowWriteService(FollowWriteRepository repository, BlockInteractionPolicy blocks,
            PostgresTransactionLockTimeout lockTimeout, DevTestDataVisibility testDataVisibility,
            FollowPushOutbox pushOutbox, @Qualifier("serviceClock") Clock clock) {
        this.repository = repository;
        this.pushOutbox = pushOutbox;
        this.blocks = blocks;
        this.lockTimeout = lockTimeout;
        this.testDataVisibility = testDataVisibility;
        this.clock = clock;
    }

    public void follow(UUID actorId, UUID targetId) {
        validateIdentifiers(actorId, targetId);
        lockTimeout.apply();
        boolean blocked = blocks.lockAndIsBlocked(actorId, targetId);
        // 차단 검사 뒤 두 회원을 잠근다. 먼저 완료된 회원 삭제는 이후 조회에 반영된다.
        Map<UUID, ActiveMember> members = repository.lockActiveMembers(List.of(actorId, targetId));
        ActiveMember actor = requireActor(members, actorId, targetId);
        if (!actor.profileAssigned()) {
            throw new PublicProfileNotAssignedException();
        }
        ActiveMember target = members.get(targetId);
        if (blocked || target == null || !target.profileAssigned()
                || (testDataVisibility.enabled() && actor.devTestAccount() != target.devTestAccount())) {
            throw new FollowTargetNotFoundException();
        }
        Instant occurredAt = clock.instant();
        UUID eventId = UUID.randomUUID();
        if (repository.insert(actorId, targetId, occurredAt, eventId)) {
            pushOutbox.enqueueFollow(eventId, actorId, targetId, occurredAt);
        }
    }

    public void unfollow(UUID actorId, UUID targetId) {
        validateIdentifiers(actorId, targetId);
        lockTimeout.apply();
        blocks.lockPair(actorId, targetId);
        requireActor(repository.lockActiveMembers(List.of(actorId)), actorId, targetId);
        repository.remove(actorId, targetId);
        pushOutbox.cancelUnsentDirection(actorId, targetId);
    }

    private static void validateIdentifiers(UUID actorId, UUID targetId) {
        if (actorId == null) {
            throw new AuthenticationRequiredException();
        }
        if (targetId == null) {
            throw new InvalidFollowException();
        }
    }

    private static ActiveMember requireActor(Map<UUID, ActiveMember> members, UUID actorId, UUID targetId) {
        ActiveMember actor = members.get(actorId);
        if (actor == null) {
            throw new AuthenticationRequiredException();
        }
        if (actorId.equals(targetId)) {
            throw new InvalidFollowException();
        }
        return actor;
    }
}
