package com.harudle.block.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.harudle.auth.domain.exception.PublicProfileNotAssignedException;
import com.harudle.auth.presentation.AuthenticationRequiredException;
import com.harudle.block.domain.InvalidBlockException;
import com.harudle.block.repository.BlockRepository;
import com.harudle.block.service.BlockCursorCodec;
import com.harudle.block.service.BlockInteractionPolicy;
import com.harudle.block.service.BlockService;
import com.harudle.block.service.exception.BlockTargetNotFoundException;
import com.harudle.common.persistence.DeadlockRetryingTransactions;
import com.harudle.common.persistence.PostgresTransactionLockTimeout;
import com.harudle.common.testdata.DevTestDataVisibility;
import com.harudle.follow.repository.FollowWriteRepository;
import com.harudle.follow.service.FollowWriteService;
import com.harudle.follow.service.exception.FollowTargetNotFoundException;
import com.harudle.follow.service.exception.InvalidFollowException;
import com.harudle.profile.service.port.PublicProfileReader;
import com.harudle.profile.service.port.PublicProfileReader.Profile;
import com.harudle.push.infrastructure.JdbcFollowPushOutbox;
import com.harudle.push.infrastructure.JpaFeedPushOutbox;
import com.harudle.push.infrastructure.PostgresFeedPushPublicationGuard;
import com.harudle.push.service.port.FeedPushOutbox;
import com.harudle.push.service.port.FollowPushOutbox;
import com.harudle.support.BlockDatabaseTestSupport;
import jakarta.persistence.EntityManager;
import java.net.URI;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@DataJpaTest(showSql = false, properties = {"spring.jpa.hibernate.ddl-auto=validate", "DEPLOY_ENV=",
        "harudle.push.fcm.enabled=true", "harudle.push.follow.enabled=true"})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({JpaBlockRepository.class, BlockService.class, BlockInteractionPolicy.class, BlockCursorCodec.class,
        PostgresTransactionLockTimeout.class, PostgresFeedPushPublicationGuard.class, JpaFeedPushOutbox.class,
        DeadlockRetryingTransactions.class, DevTestDataVisibility.class, FollowWriteRepository.class,
        FollowWriteService.class, JdbcFollowPushOutbox.class, BlockPersistenceTest.ClockConfiguration.class})
class BlockPersistenceTest extends BlockDatabaseTestSupport {
    private static final Instant NOW = Instant.parse("2026-10-22T00:00:00Z");
    @Autowired private BlockService service;
    @Autowired private FollowWriteService follows;
    @Autowired private FollowWriteRepository followWrites;
    @Autowired private BlockInteractionPolicy policy;
    @Autowired private BlockRepository repository;
    @Autowired private PostgresTransactionLockTimeout lockTimeout;
    @Autowired private FeedPushOutbox pushOutbox;
    @Autowired private FollowPushOutbox followPushOutbox;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private EntityManager entityManager;
    @Autowired private PlatformTransactionManager transactionManager;
    @MockitoBean private PublicProfileReader profiles;
    private final List<UUID> users = new ArrayList<>();
    private TransactionTemplate transactions;
    private UUID actor;
    private UUID target;

    @BeforeEach
    void setUp() {
        transactions = new TransactionTemplate(transactionManager);
        transactions.setTimeout(10);
        actor = member(null);
        target = member(null);
        when(profiles.readAll(any())).thenAnswer(invocation -> {
            Set<UUID> ids = invocation.getArgument(0);
            return ids.stream().collect(Collectors.toMap(id -> id, this::profile));
        });
    }

    @AfterEach
    void tearDown() {
        users.forEach(id -> jdbc.update("DELETE FROM users WHERE id = ?", id));
    }

    @Test
    @DisplayName("중복 차단은 최초 시각과 ID를 보존하고 상대 방향은 별도 행으로 저장한다")
    void preservesOriginalDirectionAndFirstTimestamp() {
        service.block(actor, target);
        UUID id = jdbc.queryForObject("SELECT id FROM user_blocks WHERE blocker_id = ?", UUID.class, actor);
        service.block(actor, target);
        service.block(target, actor);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM user_blocks WHERE blocker_id IN (?, ?)",
                Long.class, actor, target)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT id FROM user_blocks WHERE blocker_id = ?", UUID.class, actor))
                .isEqualTo(id);
        assertThat(service.list(actor, null, 20).items()).singleElement().satisfies(row -> {
            assertThat(row.userId()).isEqualTo(target);
            assertThat(row.blockedAt()).isEqualTo(NOW);
        });
        List<UUID> blockedIds = transactions.execute(status -> entityManager.createQuery(
                "SELECT b.blockedId FROM UserBlock b WHERE b.blockerId = :actor", UUID.class)
                .setParameter("actor", actor).getResultList());
        assertThat(blockedIds).containsExactly(target);
    }

    @Test
    @DisplayName("대상이 탈퇴해도 해제할 수 있고 상대 방향과 최초 목록 시각은 바꾸지 않는다")
    void unblocksInactiveTargetWithoutRemovingOppositeDirection() {
        service.block(actor, target);
        service.block(target, actor);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", target);
        assertThat(service.list(actor, null, 20).items()).singleElement().satisfies(row -> {
            assertThat(row.nickname()).isEqualTo("탈퇴한 사용자");
            assertThat(row.profileImageUrl()).isNull();
        });
        service.unblock(actor, target);
        service.unblock(actor, target);
        assertThat(service.list(actor, null, 20).items()).isEmpty();
        Boolean blocked = transactions.execute(status -> repository.existsBetween(actor, target));
        assertThat(blocked).isTrue();
    }

    @Test
    @DisplayName("게스트·탈퇴자·없는 회원과 자기 차단은 저장하지 않는다")
    void validatesActiveMembersAndRejectsSelf() {
        UUID guest = user(null);
        assertThatThrownBy(() -> service.block(guest, target)).isInstanceOf(AuthenticationRequiredException.class);
        assertThatThrownBy(() -> service.block(actor, guest)).isInstanceOf(BlockTargetNotFoundException.class);
        assertThatThrownBy(() -> service.block(actor, UUID.randomUUID()))
                .isInstanceOf(BlockTargetNotFoundException.class);
        assertThatThrownBy(() -> service.block(actor, actor)).isInstanceOf(InvalidBlockException.class);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", target);
        assertThatThrownBy(() -> service.block(actor, target)).isInstanceOf(BlockTargetNotFoundException.class);
        assertThat(service.list(actor, null, 20).items()).isEmpty();
    }

    @Test
    @DisplayName("dev 테스트 계정은 서로 같은 계정군의 대상만 차단할 수 있다")
    void separatesDevTestTargets() {
        UUID testActor = member("actor.loadtest.invalid");
        UUID testTarget = member("target.loadtest.invalid");
        var devRepository = new JpaBlockRepository(entityManager, new DevTestDataVisibility("dev"));
        assertThat(devRepository.isActiveTarget(actor, testTarget)).isFalse();
        assertThat(devRepository.isActiveTarget(testActor, target)).isFalse();
        assertThat(devRepository.isActiveTarget(testActor, testTarget)).isTrue();
        assertThat(devRepository.isActiveTarget(actor, target)).isTrue();
        assertThat(repository.isActiveTarget(actor, testTarget)).isTrue();
    }

    @Test
    @DisplayName("동일 시각 경계의 차단을 해제해도 본인 목록의 다음 페이지를 중복 없이 읽는다")
    void pagesAfterDeletedBoundaryWithoutLeakingIncomingBlocks() {
        UUID second = member(null);
        UUID third = member(null);
        service.block(actor, target);
        service.block(actor, second);
        service.block(third, actor);
        var page = service.list(actor, null, 1);
        assertThat(page.hasNext()).isTrue();
        UUID boundary = page.items().getFirst().userId();
        service.unblock(actor, boundary);
        var next = service.list(actor, page.nextCursor(), 1);
        assertThat(next.items()).singleElement().satisfies(row -> assertThat(row.userId()).isNotEqualTo(boundary));
        assertThat(next.hasNext()).isFalse();
        assertThat(next.items()).extracting(row -> row.userId()).doesNotContain(third);
    }

    @Test
    @DisplayName("차단은 양방향 미발송 작업만 취소하고 보낸 작업과 무관한 회원 작업은 유지한다")
    void cancelsPendingAndProcessingPermanentlyAfterUnblock() {
        UUID other = member(null);
        UUID pending = job(actor, target, "PENDING");
        UUID processing = job(target, actor, "PROCESSING");
        UUID sent = job(actor, target, "SENT");
        UUID unrelated = job(other, actor, "PENDING");
        service.block(actor, target);
        assertThat(jobStatus(pending)).isEqualTo("CANCELLED");
        assertThat(jobStatus(processing)).isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("SELECT lock_token FROM notification_outbox WHERE id = ?",
                UUID.class, processing)).isNull();
        assertThat(jdbc.queryForObject("SELECT locked_until FROM notification_outbox WHERE id = ?",
                Timestamp.class, processing)).isNull();
        assertThat(jobStatus(sent)).isEqualTo("SENT");
        assertThat(jobStatus(unrelated)).isEqualTo("PENDING");
        service.unblock(actor, target);
        assertThat(jobStatus(pending)).isEqualTo("CANCELLED");
        assertThat(jobStatus(processing)).isEqualTo("CANCELLED");
    }

    @Test
    @DisplayName("후속 실패는 차단과 기존 작업 취소를 같은 트랜잭션에서 함께 롤백한다")
    void rollsBackBlockAndCancellationTogether() {
        UUID pending = job(actor, target, "PENDING");
        registeredDevice(actor);
        registeredDevice(target);
        follows.follow(actor, target);
        follows.follow(target, actor);
        UUID followJob = followJobs(actor, target).getFirst();
        UUID reverseJob = followJobs(target, actor).getFirst();
        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> {
            service.block(actor, target);
            throw new IllegalStateException("의도한 테스트 실패");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(service.list(actor, null, 20).items()).isEmpty();
        assertThat(followCount(actor, target)).isOne();
        assertThat(followCount(target, actor)).isOne();
        assertThat(jobStatus(pending)).isEqualTo("PENDING");
        assertThat(jobStatus(followJob)).isEqualTo("PENDING");
        assertThat(jobStatus(reverseJob)).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("같은 쌍의 반대 방향 차단은 기존 접촉 잠금 종료를 기다린 뒤 새 상태를 읽는다")
    void serializesReversedPairWithConcurrentInteraction() throws Exception {
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger writerPid = new AtomicInteger();
        var executor = Executors.newFixedThreadPool(2);
        try {
            var interaction = executor.submit(() -> transactions.execute(status -> {
                boolean blocked = policy.lockAndIsBlocked(actor, target);
                locked.countDown();
                await(release);
                return blocked;
            }));
            assertThat(locked.await(5, TimeUnit.SECONDS)).isTrue();
            var block = executor.submit(() -> transactions.executeWithoutResult(status -> {
                writerPid.set(Objects.requireNonNull(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class)));
                service.block(target, actor);
            }));
            awaitAdvisoryWait(writerPid);
            assertThat(block.isDone()).isFalse();
            release.countDown();
            assertThat(interaction.get(10, TimeUnit.SECONDS)).isFalse();
            block.get(10, TimeUnit.SECONDS);
            Boolean blocked = transactions.execute(status -> policy.lockAndIsBlocked(actor, target));
            assertThat(blocked).isTrue();
        } finally {
            release.countDown();
            executor.shutdownNow();
            assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        }
    }

    @Test
    @DisplayName("정책 잠금은 트랜잭션을 요구하고 DB는 자기 차단을 거절하며 양쪽 회원 삭제에 정리한다")
    void enforcesTransactionAndDatabaseConstraints() {
        assertThatThrownBy(() -> policy.lockAndIsBlocked(actor, target))
                .isInstanceOf(IllegalTransactionStateException.class);
        assertThatThrownBy(() -> pushOutbox.cancelUnsentBetweenUsers(actor, target))
                .isInstanceOf(IllegalTransactionStateException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)",
                UUID.randomUUID(), actor, actor)).isInstanceOf(DataIntegrityViolationException.class);
        service.block(actor, target);
        service.block(target, actor);
        jdbc.update("DELETE FROM users WHERE id = ?", target);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?",
                Long.class, actor, actor)).isZero();
    }

    @Test
    @DisplayName("중복 팔로우는 최초 시각과 기기별 알림을 보존하고 본인 방향만 해제한다")
    void preservesFollowTimestampAndOppositeDirection() {
        registeredDevice(actor);
        registeredDevice(target);
        registeredDevice(target);
        follows.follow(actor, target);
        UUID firstEvent = followEvent(actor, target);
        List<UUID> firstJobs = followJobs(actor, target);
        assertThat(firstJobs).hasSize(2);
        Instant firstFollowedAt = NOW.minusSeconds(30);
        jdbc.update("UPDATE user_follows SET created_at = ? WHERE follower_id = ? AND following_id = ?",
                Timestamp.from(firstFollowedAt), actor, target);

        follows.follow(actor, target);
        follows.follow(target, actor);

        Timestamp followedAt = jdbc.queryForObject(
                "SELECT created_at FROM user_follows WHERE follower_id = ? AND following_id = ?",
                Timestamp.class, actor, target);
        assertThat(followedAt).isEqualTo(Timestamp.from(firstFollowedAt));
        assertThat(followEvent(actor, target)).isEqualTo(firstEvent);
        assertThat(followJobs(actor, target)).isEqualTo(firstJobs);
        UUID reverseJob = followJobs(target, actor).getFirst();
        markProcessing(firstJobs.getFirst());

        follows.unfollow(actor, target);
        follows.unfollow(actor, target);
        assertThat(followCount(actor, target)).isZero();
        assertThat(followCount(target, actor)).isOne();
        assertThat(firstJobs).allSatisfy(id -> assertThat(jobStatus(id)).isEqualTo("CANCELLED"));
        assertThat(jobStatus(reverseJob)).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("동시에 들어온 팔로우 두 건이 같은 기기에 알림을 한 건만 예약한다")
    void concurrentFollowRequestsCreateOneJobPerDevice() throws Exception {
        registeredDevice(target);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        Runnable follow = () -> {
            ready.countDown();
            await(start);
            follows.follow(actor, target);
        };

        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(follow);
            var second = executor.submit(follow);
            boolean bothReady = ready.await(5, TimeUnit.SECONDS);
            start.countDown();
            assertThat(bothReady).isTrue();
            first.get(10, TimeUnit.SECONDS);
            second.get(10, TimeUnit.SECONDS);
        }

        assertThat(followCount(actor, target)).isOne();
        assertThat(followJobs(actor, target)).extracting(this::jobStatus).containsExactly("PENDING");
    }

    @Test
    @DisplayName("팔로우 트랜잭션이 취소되면 발송 예약도 남지 않는다")
    void rollsBackFollowAndJobsTogether() {
        registeredDevice(target);

        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> {
            follows.follow(actor, target);
            assertThat(followJobs(actor, target)).hasSize(1);
            throw new IllegalStateException("의도한 테스트 실패");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(followCount(actor, target)).isZero();
        assertThat(followJobs(actor, target)).isEmpty();
    }

    @Test
    @DisplayName("자기 팔로우를 거절하고 탈퇴하면 두 방향 팔로우를 지운다")
    void rejectsSelfFollowAndCascadesOnWithdrawal() {
        registeredDevice(actor);
        registeredDevice(target);
        assertThatThrownBy(() -> follows.follow(actor, actor)).isInstanceOf(InvalidFollowException.class);
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)",
                actor, actor, Timestamp.from(NOW))).isInstanceOf(DataIntegrityViolationException.class);
        follows.follow(actor, target);
        follows.follow(target, actor);

        assertThat(followJobs(actor, target)).hasSize(1);
        assertThat(followJobs(target, actor)).hasSize(1);
        jdbc.update("DELETE FROM users WHERE id = ?", target);

        assertThat(followCount(actor, target)).isZero();
        assertThat(followCount(target, actor)).isZero();
        assertThat(followJobs(actor, target)).isEmpty();
        assertThat(followJobs(target, actor)).isEmpty();
        assertThatThrownBy(() -> follows.follow(actor, target)).isInstanceOf(FollowTargetNotFoundException.class);
        follows.unfollow(actor, target);
    }

    @Test
    @DisplayName("차단 후 양방향 팔로우가 없어지고 해제해도 이전 관계는 복원되지 않는다")
    void blockRemovesOnlyFollowsBetweenPair() {
        UUID other = member(null);
        registeredDevice(actor);
        registeredDevice(target);
        follows.follow(actor, target);
        follows.follow(target, actor);
        follows.follow(other, actor);
        UUID firstEvent = followEvent(actor, target);
        UUID forwardJob = followJobs(actor, target).getFirst();
        UUID reverseJob = followJobs(target, actor).getFirst();
        UUID unrelatedJob = followJobs(other, actor).getFirst();
        markProcessing(reverseJob);

        service.block(actor, target);

        assertThat(followCount(actor, target)).isZero();
        assertThat(followCount(target, actor)).isZero();
        assertThat(followCount(other, actor)).isOne();
        assertThat(jobStatus(forwardJob)).isEqualTo("CANCELLED");
        assertThat(jobStatus(reverseJob)).isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("SELECT lock_token FROM notification_outbox WHERE id = ?",
                UUID.class, reverseJob)).isNull();
        assertThat(jobStatus(unrelatedJob)).isEqualTo("PENDING");
        assertThatThrownBy(() -> follows.follow(actor, target)).isInstanceOf(FollowTargetNotFoundException.class);
        assertThatThrownBy(() -> follows.follow(target, actor)).isInstanceOf(FollowTargetNotFoundException.class);

        service.unblock(actor, target);

        assertThat(followCount(actor, target)).isZero();
        assertThat(followCount(target, actor)).isZero();
        follows.follow(actor, target);
        assertThat(followCount(actor, target)).isOne();
        assertThat(followEvent(actor, target)).isNotEqualTo(firstEvent);
        assertThat(jobStatus(forwardJob)).isEqualTo("CANCELLED");
        assertThat(followJobs(actor, target)).extracting(this::jobStatus)
                .containsExactlyInAnyOrder("CANCELLED", "PENDING");
        assertThat(jobStatus(reverseJob)).isEqualTo("CANCELLED");
    }

    @Test
    @DisplayName("비회원이거나 공개 프로필을 배정하지 않은 회원은 팔로우할 수 없다")
    void rejectsInactiveActorAndUnavailableTarget() {
        UUID guest = user(null);
        jdbc.update("UPDATE users SET nickname = NULL, profile_image_code = NULL WHERE id = ?", target);
        assertThatThrownBy(() -> follows.follow(guest, actor)).isInstanceOf(AuthenticationRequiredException.class);
        assertThatThrownBy(() -> follows.follow(actor, guest)).isInstanceOf(FollowTargetNotFoundException.class);
        assertThatThrownBy(() -> follows.follow(actor, target)).isInstanceOf(FollowTargetNotFoundException.class);
        assertThat(followCount(actor, target)).isZero();
    }

    @Test
    @DisplayName("공개 프로필이 없는 회원은 기존 관계를 해제할 수 있고 새 관계는 만들 수 없다")
    void requiresAssignedActorProfileOnlyForCreatingFollow() {
        follows.follow(actor, target);
        jdbc.update("UPDATE users SET nickname = NULL, profile_image_code = NULL WHERE id = ?", actor);

        follows.unfollow(actor, target);
        assertThatThrownBy(() -> follows.follow(actor, target))
                .isInstanceOf(PublicProfileNotAssignedException.class);
        assertThat(followCount(actor, target)).isZero();
    }

    @Test
    @DisplayName("개발 환경의 일반 회원과 부하 테스트 회원은 서로 팔로우할 수 없다")
    void keepsDevTestAccountsInSeparateFollowPartition() {
        UUID testUser = member(actor + "@local.loadtest.invalid");
        UUID otherTestUser = member(target + "@local.loadtest.invalid");
        var devFollows = new FollowWriteService(followWrites, policy, lockTimeout,
                new DevTestDataVisibility("dev"), followPushOutbox, Clock.fixed(NOW, ZoneOffset.UTC));

        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> devFollows.follow(actor, testUser)))
                .isInstanceOf(FollowTargetNotFoundException.class);
        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> devFollows.follow(testUser, actor)))
                .isInstanceOf(FollowTargetNotFoundException.class);
        transactions.executeWithoutResult(status -> devFollows.follow(testUser, otherTestUser));

        assertThat(followCount(actor, testUser)).isZero();
        assertThat(followCount(testUser, actor)).isZero();
        assertThat(followCount(testUser, otherTestUser)).isOne();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("팔로우와 차단이 동시에 들어오면 동일 사용자 쌍의 선행 트랜잭션을 기다린다")
    void serializesFollowAndBlock(boolean followsFirst) throws Exception {
        registeredDevice(target);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger writerPid = new AtomicInteger();
        var executor = Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(() -> transactions.executeWithoutResult(status -> {
                if (followsFirst) {
                    follows.follow(actor, target);
                } else {
                    service.block(target, actor);
                }
                locked.countDown();
                await(release);
            }));
            assertThat(locked.await(5, TimeUnit.SECONDS)).isTrue();
            var second = executor.submit(() -> transactions.executeWithoutResult(status -> {
                writerPid.set(Objects.requireNonNull(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class)));
                if (followsFirst) {
                    service.block(target, actor);
                } else {
                    follows.follow(actor, target);
                }
            }));
            awaitAdvisoryWait(writerPid);
            assertThat(second.isDone()).isFalse();
            release.countDown();
            first.get(10, TimeUnit.SECONDS);
            if (followsFirst) {
                second.get(10, TimeUnit.SECONDS);
                assertThat(followJobs(actor, target)).extracting(this::jobStatus).containsExactly("CANCELLED");
            } else {
                assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                        .hasCauseInstanceOf(FollowTargetNotFoundException.class);
                assertThat(followJobs(actor, target)).isEmpty();
            }
            assertThat(followCount(actor, target)).isZero();
        } finally {
            release.countDown();
            executor.shutdownNow();
            assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        }
    }

    @Test
    @DisplayName("선행 탈퇴가 커밋되면 대기하던 팔로우는 사라진 회원을 대상으로 저장하지 않는다")
    void readsWithdrawalAfterWaitingOnMemberRow() throws Exception {
        CountDownLatch deleted = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger followerPid = new AtomicInteger();
        var executor = Executors.newFixedThreadPool(2);
        try {
            var withdrawal = executor.submit(() -> transactions.executeWithoutResult(status -> {
                jdbc.update("DELETE FROM users WHERE id = ?", target);
                deleted.countDown();
                await(release);
            }));
            assertThat(deleted.await(5, TimeUnit.SECONDS)).isTrue();
            var follow = executor.submit(() -> transactions.executeWithoutResult(status -> {
                followerPid.set(Objects.requireNonNull(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class)));
                follows.follow(actor, target);
            }));
            awaitLockWait(followerPid, "transactionid");
            release.countDown();
            withdrawal.get(10, TimeUnit.SECONDS);
            assertThatThrownBy(() -> follow.get(10, TimeUnit.SECONDS))
                    .hasCauseInstanceOf(FollowTargetNotFoundException.class);
            assertThat(followCount(actor, target)).isZero();
        } finally {
            release.countDown();
            executor.shutdownNow();
            assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        }
    }

    private void markProcessing(UUID jobId) {
        jdbc.update("""
                UPDATE notification_outbox
                SET status = 'PROCESSING', lock_token = ?, locked_until = ?, attempt_count = 1
                WHERE id = ?
                """, UUID.randomUUID(), Timestamp.from(NOW.plusSeconds(60)), jobId);
    }

    private void registeredDevice(UUID userId) {
        UUID session = UUID.randomUUID();
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, userId);
        jdbc.update("""
                INSERT INTO refresh_tokens (user_id, token_hash, expires_at, session_id)
                VALUES (?, ?, CURRENT_TIMESTAMP + interval '1 day', ?)
                """, userId, session.toString().replace("-", "").repeat(2), session);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, ?, ?)
                """, UUID.randomUUID(), userId, UUID.randomUUID(), UUID.randomUUID().toString(), session);
    }

    private UUID followEvent(UUID followerId, UUID followingId) {
        return jdbc.queryForObject("""
                SELECT event_id FROM user_follows WHERE follower_id = ? AND following_id = ?
                """, UUID.class, followerId, followingId);
    }

    private List<UUID> followJobs(UUID followerId, UUID followingId) {
        return jdbc.queryForList("""
                SELECT id FROM notification_outbox WHERE event_type = 'FOLLOW_CREATED'
                    AND follow_actor_user_id = ? AND recipient_user_id = ?
                ORDER BY id
                """, UUID.class, followerId, followingId);
    }

    private Long followCount(UUID followerId, UUID followingId) {
        return jdbc.queryForObject("SELECT count(*) FROM user_follows WHERE follower_id = ? AND following_id = ?",
                Long.class, followerId, followingId);
    }

    private Profile profile(UUID userId) {
        Profile profile = mock(Profile.class);
        when(profile.id()).thenReturn(userId);
        when(profile.nickname()).thenReturn("차단 회원");
        when(profile.profileImageUrl()).thenReturn(URI.create("https://example.com/profile.svg"));
        return profile;
    }

    private UUID user(String email) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO users (id, primary_email, name, nickname, profile_image_code)
                VALUES (?, ?, '차단통합회원', ?, 1)
                """, id, email, "차단" + id.toString().substring(0, 8));
        users.add(id);
        return id;
    }

    private UUID member(String email) {
        UUID id = user(email);
        jdbc.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', ?)",
                id, id.toString());
        return id;
    }

    private UUID job(UUID author, UUID recipient, String status) {
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '테스트')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'))", feed, diary);
        jdbc.update("INSERT INTO push_registrations (id, user_id, device_id, recipient_value) VALUES (?, ?, ?, ?)",
                registration, recipient, UUID.randomUUID(), UUID.randomUUID().toString());
        jdbc.update("""
                INSERT INTO notification_outbox (id, event_id, feed_id, recipient_user_id, push_registration_id,
                    status, lock_token, locked_until, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, UUID.randomUUID(), feed, recipient, registration, status,
                "PROCESSING".equals(status) ? UUID.randomUUID() : null,
                "PROCESSING".equals(status) ? Timestamp.from(NOW.plusSeconds(300)) : null,
                "SENT".equals(status) ? Timestamp.from(NOW) : null);
        return id;
    }

    private String jobStatus(UUID id) {
        return jdbc.queryForObject("SELECT status FROM notification_outbox WHERE id = ?", String.class, id);
    }

    private void awaitAdvisoryWait(AtomicInteger pid) throws Exception {
        awaitLockWait(pid, "advisory");
    }

    private void awaitLockWait(AtomicInteger pid, String event) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            Long count = jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity "
                    + "WHERE pid = ? AND wait_event_type = 'Lock' AND wait_event = ?", Long.class, pid.get(), event);
            if (Long.valueOf(1).equals(count)) {
                return;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("DB 잠금 대기를 확인하지 못했습니다: " + event);
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new AssertionError("잠금 해제 신호를 기다리지 못했습니다.");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new AssertionError("잠금 테스트가 중단됐습니다.");
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class ClockConfiguration {
        @Bean
        Clock serviceClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }
}
