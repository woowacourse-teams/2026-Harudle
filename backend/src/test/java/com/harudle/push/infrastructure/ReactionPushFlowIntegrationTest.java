package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.google.firebase.ErrorCode;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.MessagingErrorCode;
import com.harudle.category.service.port.CategoryReader;
import com.harudle.comment.repository.CommentRepository;
import com.harudle.comment.service.CommentCursorCodec;
import com.harudle.comment.service.CommentService;
import com.harudle.common.persistence.DeadlockRetryingTransactions;
import com.harudle.feed.repository.FeedLikeRepository;
import com.harudle.feed.service.FeedDeletionService;
import com.harudle.feed.service.FeedLikeService;
import com.harudle.feed.service.exception.FeedNotFoundException;
import com.harudle.feed.service.port.FeedInteractionPort;
import com.harudle.notification.repository.NotificationRepository;
import com.harudle.notification.repository.NotificationSnapshot;
import com.harudle.notification.service.port.InAppNotificationRecorder;
import com.harudle.profile.service.port.PublicNicknameReader;
import com.harudle.profile.service.port.PublicProfileReader;
import com.harudle.push.service.ReactionPushProperties;
import com.harudle.push.service.port.FeedPushOutbox;
import com.harudle.push.service.port.FeedPushPublicationGuard;
import com.harudle.push.service.port.PushJobCancellation;
import com.harudle.push.service.port.ReactionPushOutbox;
import com.harudle.push.service.port.ReactionPushOutbox.LikeDigestRequest;
import com.harudle.push.service.port.ReactionPushOutbox.LikeDigestScheduleResult;
import com.harudle.support.ServiceIntegrationTestSupport;
import jakarta.persistence.EntityManager;
import java.net.URI;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * 좋아요 묶음과 댓글 푸시를 실제 DB, 실제 반응 서비스, 실제 큐와 워커로 확인한다. FCM 호출만 mock이다.
 * 컨텍스트의 FCM 설정은 꺼져 있으므로, 좋아요 묶음은 FCM이 켜진 아웃박스를 테스트에서 직접 만들어 쓴다.
 * 설정은 FeedPushFlowIntegrationTest와 같아 같은 컨텍스트를 재사용한다.
 */
@Testcontainers(disabledWithoutDocker = true)
class ReactionPushFlowIntegrationTest extends ServiceIntegrationTestSupport {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transactions;
    @Autowired private EntityManager entityManager;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private FeedPushPublicationGuard publicationGuard;
    @Autowired private FeedInteractionPort feedInteractionPort;
    @Autowired private FeedLikeRepository feedLikeRepository;
    @Autowired private InAppNotificationRecorder recorder;
    @Autowired private DeadlockRetryingTransactions retrying;
    @Autowired private CommentRepository commentRepository;
    @Autowired private CommentCursorCodec cursorCodec;
    @Autowired private ObjectProvider<PublicProfileReader> profileProvider;
    @Autowired private ReactionPushOutbox contextOutbox;
    @Autowired private FeedLikeService contextLikes;
    @Autowired private FeedDeletionService feedDeletion;
    @Autowired private FeedPushOutbox feedOutbox;
    @Autowired private PushJobCancellation cancellation;
    @Autowired private NotificationRepository notifications;
    @Autowired private JdbcPushDeliveryQueue queue;
    @Autowired private LikeDigestFixation fixation;
    @MockitoBean private CategoryReader categories;
    @MockitoBean private PublicProfileReader profiles;
    @MockitoBean private FcmFeedPushSender sender;

    private final List<UUID> users = new ArrayList<>();
    // moderation_states.target_id에는 FK가 없어 users 삭제로 지워지지 않으므로 따로 모아 지운다.
    private final List<Object[]> restrictions = new ArrayList<>();
    private final Map<UUID, String> nicknames = new HashMap<>();
    private final MutableClock clock = new MutableClock();
    // 발송 시점의 닉네임 변경을 표현하려고 테스트 맵에서 읽는다. @MockitoBean으로 두면 컨텍스트 캐시 키가
    // FeedPushFlowIntegrationTest와 달라지므로, 직접 만드는 워커에만 넘긴다.
    private final PublicNicknameReader nicknameReader = userId -> Optional.ofNullable(nicknames.get(userId));
    private Instant base;
    private JpaReactionPushOutbox enabledOutbox;
    private FeedLikeService likes;
    private CommentService comments;

    @BeforeEach
    void setUp() {
        base = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        clock.set(base);
        when(profiles.readAll(anySet())).thenAnswer(invocation -> {
            Map<UUID, PublicProfileReader.Profile> found = new HashMap<>();
            for (Object id : (Set<?>) invocation.getArgument(0)) {
                String nickname = nicknames.get((UUID) id);
                if (nickname != null) {
                    found.put((UUID) id, new PublicProfileReader.Profile((UUID) id, nickname,
                            URI.create("https://example.com/profile.png"), null));
                }
            }
            return found;
        });
        enabledOutbox = new JpaReactionPushOutbox(entityManager, events, jdbc, ReactionPushProperties.defaults(),
                clock, true);
        likes = new FeedLikeService(feedInteractionPort, feedLikeRepository, recorder, enabledOutbox,
                retrying, clock);
        comments = new CommentService(commentRepository, feedInteractionPort, recorder, profileProvider, cursorCodec,
                publicationGuard, enabledOutbox, retrying, clock);
    }

    @AfterEach
    void tearDown() {
        for (Object[] restriction : restrictions) {
            jdbc.update("DELETE FROM moderation_states WHERE target_type = ? AND target_id = ?", restriction);
        }
        restrictions.clear();
        for (UUID user : users) {
            jdbc.update("DELETE FROM users WHERE id = ?", user);
        }
        reset(sender);
    }

    @Test
    @DisplayName("첫 좋아요는 인앱 LIKE와 10분 뒤 기기별 묶음 작업을 만들고 창 안의 좋아요는 흡수한다")
    void opensDigestOnFirstLikeAndAbsorbsLikesInWindow() {
        UUID author = member("작성자");
        device(author);
        device(author);
        UUID feed = feed(author, base);

        likeAt(member("비"), feed, base.plusSeconds(450));
        likeAt(member("씨"), feed, base.plusSeconds(720));
        likeAt(member("디"), feed, base.plusSeconds(780));

        assertThat(count("SELECT count(*) FROM notifications WHERE feed_id = ? AND type = 'LIKE'", feed)).isEqualTo(3);
        Map<String, Object> digest = jdbc.queryForMap("SELECT * FROM like_push_digests WHERE feed_id = ?", feed);
        assertThat(digest.get("status")).isEqualTo("OPEN");
        assertThat(instant(digest.get("window_started_at"))).isEqualTo(base.plusSeconds(450));
        assertThat(instant(digest.get("scheduled_at"))).isEqualTo(base.plusSeconds(1050));
        assertThat(jdbc.queryForList("""
                SELECT available_at FROM notification_outbox
                WHERE event_id = ? AND event_type = 'LIKE_DIGEST' AND status = 'PENDING'
                """, OffsetDateTime.class, digest.get("id"))).hasSize(2)
                .allSatisfy(at -> assertThat(at.toInstant()).isEqualTo(base.plusSeconds(1050)));
        assertThat(jdbc.queryForObject("SELECT deadline_base_at FROM notification_outbox WHERE event_id = ? LIMIT 1",
                OffsetDateTime.class, digest.get("id")).toInstant()).isEqualTo(base.plusSeconds(1050));
    }

    @Test
    @DisplayName("첫 점유 때 개수와 최근 작성자를 고정하고 두 기기에 같은 개수와 발송 시점 닉네임으로 보낸다")
    void fixesCountOnFirstClaimAndSendsSameValueToEveryDevice() throws Exception {
        UUID author = member("작성자");
        device(author);
        device(author);
        UUID feed = feed(author, base.minus(Duration.ofDays(30)));
        likeAt(member("비"), feed, base);
        likeAt(member("씨"), feed, base.plusSeconds(180));
        UUID latest = member("하루");
        likeAt(latest, feed, base.plusSeconds(420));

        runWorkerAt(base.plus(Duration.ofMinutes(10)));

        Map<String, Object> digest = jdbc.queryForMap("SELECT * FROM like_push_digests WHERE feed_id = ?", feed);
        assertThat(digest.get("status")).isEqualTo("SENT");
        assertThat(digest.get("like_count")).isEqualTo(3);
        assertThat(digest.get("latest_actor_user_id")).isEqualTo(latest);
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender, times(2)).send(any(), sent.capture());
        assertThat(sent.getAllValues()).allSatisfy(message -> {
            assertThat(message.title()).isEqualTo("내 만화에 좋아요가 도착했어요");
            assertThat(message.body()).isEqualTo("하루님 외 2명이 좋아요를 눌렀어요.");
            assertThat(message.data()).containsEntry("type", "LIKE_DIGEST").containsEntry("likeCount", "3")
                    .containsEntry("feedId", feed.toString());
        });
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ? AND status = 'SENT'",
                digest.get("id"))).isEqualTo(2);
    }

    @Test
    @DisplayName("고정 뒤 취소와 새 좋아요는 SENT 묶음을 바꾸지 않고 새 좋아요는 다음 묶음을 연다")
    void keepsFixedValueAndOpensNextDigestAfterSent() throws Exception {
        UUID author = member("작성자");
        UUID first = device(author);
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        UUID c = member("씨");
        UUID d = member("하루");
        likeAt(b, feed, base);
        likeAt(c, feed, base.plusSeconds(180));
        likeAt(d, feed, base.plusSeconds(420));
        UUID digest = digestId(feed);
        // 첫 기기 작업만 먼저 처리되도록 둘째 기기 작업을 뒤로 미룬다.
        jdbc.update("UPDATE notification_outbox SET available_at = ? WHERE event_id = ? AND push_registration_id <> ?",
                time(base.plusSeconds(631)), digest, first);
        runWorkerAt(base.plusSeconds(600));
        clock.set(base.plusSeconds(610));
        likes.unlike(c, feed);
        nicknames.put(d, "하루하루");
        likeAt(member("이"), feed, base.plusSeconds(620));

        runWorkerAt(base.plusSeconds(631));

        assertThat(jdbc.queryForObject("SELECT like_count FROM like_push_digests WHERE id = ?", Integer.class, digest))
                .isEqualTo(3);
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender, times(2)).send(any(), sent.capture());
        assertThat(sent.getAllValues().get(1).body()).isEqualTo("하루하루님 외 2명이 좋아요를 눌렀어요.");
        assertThat(sent.getAllValues().get(1).data()).containsEntry("likeCount", "3");
        Map<String, Object> next = jdbc.queryForMap(
                "SELECT * FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'", feed);
        assertThat(instant(next.get("window_started_at"))).isEqualTo(base.plusSeconds(620));
        assertThat(instant(next.get("scheduled_at"))).isEqualTo(base.plusSeconds(1220));
    }

    @Test
    @DisplayName("차단, 탈퇴, 수신자 본인의 좋아요는 빼고 남은 좋아요가 없으면 SKIPPED로 닫고 작업을 모두 취소한다")
    void excludesBlockedWithdrawnAndSelfLikes() throws Exception {
        UUID author = member("작성자");
        device(author);
        device(author);
        UUID feed = feed(author, base);
        UUID blocked = member("씨");
        UUID withdrawn = member("에이치");
        likeAt(blocked, feed, base);
        likeAt(withdrawn, feed, base.plusSeconds(60));
        likeAt(author, feed, base.plusSeconds(120));
        block(author, blocked);
        jdbc.update("DELETE FROM users WHERE id = ?", withdrawn);

        runWorkerAt(base.plusSeconds(600));

        verify(sender, never()).send(any(), any());
        assertThat(jdbc.queryForObject("SELECT status FROM like_push_digests WHERE feed_id = ?", String.class, feed))
                .isEqualTo("SKIPPED");
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ? AND status = 'CANCELLED'", feed))
                .isEqualTo(2);
    }

    @Test
    @DisplayName("일부만 빠지면 남은 좋아요 중 가장 최근 작성자의 닉네임과 남은 개수로 보낸다")
    void sendsRemainingCountWithLatestCountedActor() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        UUID c = member("씨");
        likeAt(b, feed, base);
        likeAt(c, feed, base.plusSeconds(360));
        block(c, author);

        runWorkerAt(base.plusSeconds(600));

        assertThat(jdbc.queryForObject("SELECT latest_actor_user_id FROM like_push_digests WHERE feed_id = ?",
                UUID.class, feed)).isEqualTo(b);
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(any(), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo("비님이 좋아요를 눌렀어요.");
        assertThat(sent.getValue().data()).containsEntry("likeCount", "1");
    }

    @Test
    @DisplayName("고정된 작성자가 고정 뒤 탈퇴하면 개수는 그대로 두고 닉네임 없이 인원만 보낸다")
    void sendsWithoutNicknameWhenFixedActorWithdraws() throws Exception {
        UUID author = member("작성자");
        UUID first = device(author);
        device(author);
        UUID feed = feed(author, base);
        UUID d = member("디");
        likeAt(member("비"), feed, base);
        likeAt(d, feed, base.plusSeconds(60));
        UUID digest = digestId(feed);
        jdbc.update("UPDATE notification_outbox SET available_at = ? WHERE event_id = ? AND push_registration_id <> ?",
                time(base.plusSeconds(700)), digest, first);
        runWorkerAt(base.plusSeconds(600));
        jdbc.update("DELETE FROM users WHERE id = ?", d);

        runWorkerAt(base.plusSeconds(700));

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender, times(2)).send(any(), sent.capture());
        assertThat(sent.getAllValues().get(1).body()).isEqualTo("2명이 좋아요를 눌렀어요.");
        assertThat(sent.getAllValues().get(1).data()).containsEntry("likeCount", "2");
        assertThat(jdbc.queryForObject("SELECT like_count FROM like_push_digests WHERE id = ?", Integer.class, digest))
                .isEqualTo(2);
    }

    @Test
    @DisplayName("기기가 없으면 묶음 없이 인앱만 남고 FCM이 꺼진 환경은 묶음을 만들지 않는다")
    void skipsDigestWithoutDeviceOrWhenPushDisabled() {
        UUID author = member("작성자");
        UUID feed = feed(author, base);
        UUID liker = member("비");

        ReactionPushOutbox.LikeDigestScheduleResult noDevice = transactions.execute(status ->
                enabledOutbox.scheduleLikeDigest(new LikeDigestRequest(feed, author, base)));
        assertThat(noDevice).isEqualTo(LikeDigestScheduleResult.NO_DEVICE);
        device(author);
        contextLikes.like(liker, feed);
        contextLikes.like(member("씨"), feed);

        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", feed)).isZero();
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ?", feed)).isZero();
        assertThat(count("SELECT count(*) FROM notifications WHERE feed_id = ? AND type = 'LIKE'", feed)).isEqualTo(2);
    }

    @Test
    @DisplayName("FCM이 꺼진 환경은 댓글 푸시 작업을 만들지 않고 인앱 알림만 남긴다")
    void skipsCommentPushWhenPushDisabled() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        CommentService disabledComments = new CommentService(commentRepository, feedInteractionPort, recorder,
                profileProvider, cursorCodec, publicationGuard, contextOutbox, retrying, clock);

        UUID comment = disabledComments.create(member("비"), feed, "댓글").id();

        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ?", comment)).isZero();
        assertThat(count("SELECT count(*) FROM notifications WHERE source_action_id = ?", comment)).isEqualTo(1);
    }

    @Test
    @DisplayName("기기 등록 해제로 작업이 모두 취소되면 같은 트랜잭션에서 묶음을 닫는다")
    void closesDigestWhenAllJobsAreCancelledByRegistration() {
        UUID author = member("작성자");
        UUID first = device(author);
        UUID second = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);

        transactions.executeWithoutResult(status -> cancellation.cancelByRegistration(first, base));
        assertThat(digestStatus(feed)).isEqualTo("OPEN");
        transactions.executeWithoutResult(status -> cancellation.cancelByRegistration(second, base));

        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ? AND status = 'CANCELLED'", feed))
                .isEqualTo(2);
    }

    @Test
    @DisplayName("CASCADE로 작업이 사라진 OPEN 묶음은 다음 좋아요 때 닫고 새 묶음을 연다")
    void replacesDigestWhoseJobsWereDeletedByCascade() {
        UUID author = member("작성자");
        UUID old = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID first = digestId(feed);
        jdbc.update("DELETE FROM push_registrations WHERE id = ?", old);
        device(author);

        likeAt(member("씨"), feed, base.plusSeconds(360));

        assertThat(jdbc.queryForObject("SELECT status FROM like_push_digests WHERE id = ?", String.class, first))
                .isEqualTo("SKIPPED");
        Map<String, Object> next = jdbc.queryForMap(
                "SELECT * FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'", feed);
        assertThat(instant(next.get("window_started_at"))).isEqualTo(base.plusSeconds(360));
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ?", next.get("id"))).isEqualTo(1);
    }

    @Test
    @DisplayName("재시도 기한이 지난 묶음 작업은 RETRY_DEADLINE으로 끝내고 묶음도 닫는다")
    void expiresDigestJobsAndClosesDigest() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);

        assertThat(queue.expire(base.plus(Duration.ofHours(24)).plusSeconds(601))).isEqualTo(1);

        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(jdbc.queryForObject("SELECT last_error_code FROM notification_outbox WHERE feed_id = ?",
                String.class, feed)).isEqualTo("RETRY_DEADLINE");
    }

    @Test
    @DisplayName("피드 삭제는 세 종류의 미발송 작업을 모두 취소하고 OPEN 묶음을 닫는다")
    void feedDeletionCancelsEveryEventTypeAndClosesDigest() {
        UUID author = member("작성자");
        UUID reader = member("독자");
        UUID readerDevice = device(reader);
        device(author);
        UUID feed = feed(author, base);
        jdbc.update("""
                INSERT INTO notification_outbox
                    (id, event_id, feed_id, recipient_user_id, push_registration_id, available_at, deadline_base_at)
                VALUES (gen_random_uuid(), gen_random_uuid(), ?, ?, ?, ?, ?)
                """, feed, reader, readerDevice, time(base), time(base));
        comments.create(reader, feed, "좋아요!");
        likeAt(reader, feed, base);

        int cancelled = transactions.execute(status -> feedOutbox.cancelUnsentByFeed(feed));

        assertThat(cancelled).isEqualTo(3);
        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(jdbc.queryForObject("SELECT closed_at IS NOT NULL FROM like_push_digests WHERE feed_id = ?",
                Boolean.class, feed)).isTrue();
    }

    @Test
    @DisplayName("댓글은 피드 작성자와 기존 참여자 모두에게 인앱과 기기별 푸시를 예약하고 역할별 문구로 보낸다")
    void notifiesFeedAuthorAndParticipantsLikeAThread() throws Exception {
        UUID a = member("에이");
        UUID b = member("비");
        UUID c = member("씨");
        UUID d = member("디디");
        device(a);
        device(b);
        device(b);
        device(c);
        UUID feed = feed(a, base.minus(Duration.ofDays(30)));
        comments.create(b, feed, "첫 댓글");
        comments.create(c, feed, "둘째 댓글");
        comments.create(b, feed, "셋째 댓글");
        jdbc.update("UPDATE notification_outbox SET status = 'CANCELLED' WHERE feed_id = ?", feed);

        UUID comment = comments.create(d, feed, "좋아요!").id();

        assertThat(jdbc.queryForList("""
                SELECT recipient_user_id FROM notifications WHERE source_action_id = ? AND type = 'COMMENT'
                """, UUID.class, comment)).containsExactlyInAnyOrder(a, b, c);
        assertThat(count("""
                SELECT count(*) FROM notification_outbox
                WHERE event_id = ? AND event_type = 'COMMENT_CREATED' AND available_at = ? AND deadline_base_at = ?
                """, comment, time(base), time(base))).isEqualTo(4);
        Map<UUID, Boolean> roles = new HashMap<>();
        for (UUID recipient : List.of(a, b)) {
            NotificationSnapshot snapshot = notifications.findAfter(recipient, Optional.empty(), 50).stream()
                    .filter(row -> row.actorId() != null && row.actorId().equals(d)).findFirst().orElseThrow();
            roles.put(recipient, snapshot.recipientIsFeedAuthor());
        }
        assertThat(roles).containsEntry(a, true).containsEntry(b, false);

        runWorkerAt(base.plusSeconds(5));

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender, times(4)).send(any(), sent.capture());
        assertThat(sent.getAllValues()).extracting(PushMessage::body).containsExactlyInAnyOrder(
                "디디님이 내 만화에 댓글을 남겼어요.", "디디님이 참여한 만화에 댓글을 남겼어요.",
                "디디님이 참여한 만화에 댓글을 남겼어요.", "디디님이 참여한 만화에 댓글을 남겼어요.");
        assertThat(sent.getAllValues()).allSatisfy(message -> {
            assertThat(message.title()).isEqualTo("새 댓글이 달렸어요");
            assertThat(message.data()).containsEntry("type", "COMMENT_CREATED")
                    .containsEntry("eventId", comment.toString()).doesNotContainValue("좋아요!");
            assertThat(message.body()).doesNotContain("좋아요!");
        });
    }

    @Test
    @DisplayName("댓글 작성자 본인과 탈퇴, 차단 관계, 삭제나 제한된 댓글만 남은 회원은 빼고 참여자끼리의 차단은 보지 않는다")
    void excludesInvalidParticipants() {
        UUID a = member("에이");
        UUID feed = feed(a, base);
        UUID deletedOnly = member("삭제");
        UUID moderatedOnly = member("제한");
        UUID withdrawn = member("탈퇴");
        UUID blocksActor = member("씨");
        UUID blockedByAuthor = member("이");
        UUID g = member("지");
        UUID h = member("에이치");
        UUID d = member("디");
        comments.create(deletedOnly, feed, "지울 댓글");
        UUID moderated = comments.create(moderatedOnly, feed, "제한 댓글").id();
        comments.create(withdrawn, feed, "탈퇴 전 댓글");
        comments.create(blocksActor, feed, "차단한 회원");
        comments.create(blockedByAuthor, feed, "작성자에게 차단된 회원");
        comments.create(g, feed, "지");
        comments.create(h, feed, "에이치");
        comments.create(d, feed, "디의 예전 댓글");
        jdbc.update("UPDATE comments SET deleted_at = CURRENT_TIMESTAMP WHERE author_id = ?", deletedOnly);
        restrict("COMMENT", moderated);
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", withdrawn);
        block(blocksActor, d);
        block(a, blockedByAuthor);
        block(g, h);

        UUID comment = comments.create(d, feed, "새 댓글").id();

        assertThat(jdbc.queryForList("SELECT recipient_user_id FROM notifications WHERE source_action_id = ?",
                UUID.class, comment)).containsExactlyInAnyOrder(a, g, h);
    }

    @Test
    @DisplayName("참여자는 인원 제한 없이 제외 조건에 걸리지 않은 모든 댓글 작성자다")
    void returnsEveryParticipantWithoutLimit() {
        UUID a = member("에이");
        UUID feed = feed(a, base);
        UUID d = member("디");
        List<UUID> expected = new ArrayList<>();
        for (int index = 0; index < 60; index++) {
            UUID participant = member("피" + index);
            comment(feed, participant, UUID.randomUUID(), base.plusSeconds(index));
            expected.add(participant);
        }
        UUID blocked = member("차단");
        comment(feed, blocked, UUID.randomUUID(), base.plusSeconds(100));
        block(blocked, d);

        List<UUID> participants = transactions.execute(status ->
                commentRepository.findPushParticipants(feed, d, a));

        assertThat(participants).containsExactlyInAnyOrderElementsOf(expected);
    }

    @Test
    @DisplayName("수신자가 드라이버의 바인드 값 한도(65,535)를 넘어도 인앱 알림과 댓글 푸시 작업이 저장된다")
    void storesCommentNotificationsBeyondBindParameterLimit() {
        UUID a = member("에이");
        device(a);
        UUID b = member("비");
        UUID feed = feed(a, base);
        UUID commentId = UUID.randomUUID();
        comment(feed, b, commentId, base);
        Set<UUID> recipients = new LinkedHashSet<>();
        recipients.add(a);
        while (recipients.size() < 70_001) {
            recipients.add(UUID.randomUUID());
        }

        transactions.executeWithoutResult(status -> {
            recorder.recordAll(new InAppNotificationRecorder.Broadcast(commentId,
                    InAppNotificationRecorder.Type.COMMENT, feed, b, recipients, base));
            enabledOutbox.enqueueComment(new ReactionPushOutbox.CommentCreated(commentId, feed, b, recipients, base));
        });

        assertThat(count("SELECT count(*) FROM notifications WHERE source_action_id = ?", commentId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ? AND recipient_user_id = ?",
                commentId, a)).isEqualTo(1);
    }

    @Test
    @DisplayName("댓글 삭제와 차단은 미발송 댓글 푸시를 취소하고 인앱 알림은 남긴다")
    void cancelsCommentPushOnDeletionAndBlock() {
        UUID a = member("에이");
        UUID b = member("비");
        UUID c = member("씨");
        UUID d = member("디");
        device(a);
        device(b);
        device(c);
        UUID feed = feed(a, base);
        comments.create(b, feed, "비");
        comments.create(c, feed, "씨");
        jdbc.update("UPDATE notification_outbox SET status = 'CANCELLED' WHERE feed_id = ?", feed);
        UUID first = comments.create(d, feed, "첫 댓글").id();
        UUID second = comments.create(d, feed, "둘째 댓글").id();

        comments.delete(d, first);
        transactions.executeWithoutResult(status -> feedOutbox.cancelUnsentBetweenUsers(b, d));
        transactions.executeWithoutResult(status -> feedOutbox.cancelUnsentBetweenUsers(a, c));

        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ? AND status = 'CANCELLED'",
                first)).isEqualTo(3);
        assertThat(count("SELECT count(*) FROM notifications WHERE source_action_id = ?", first)).isEqualTo(3);
        assertThat(jdbc.queryForList("""
                SELECT recipient_user_id FROM notification_outbox WHERE event_id = ? AND status = 'PENDING'
                """, UUID.class, second)).containsExactly(a);
    }

    @Test
    @DisplayName("발송 직전에 댓글 작성자가 탈퇴했거나 피드 작성자와 차단되면 그 작업만 취소한다")
    void rechecksCommentAuthorBeforeSending() throws Exception {
        UUID a = member("에이");
        UUID b = member("비");
        UUID d = member("디");
        UUID e = member("이");
        device(a);
        device(b);
        UUID feed = feed(a, base);
        comments.create(b, feed, "비");
        jdbc.update("UPDATE notification_outbox SET status = 'CANCELLED' WHERE feed_id = ?", feed);
        UUID byD = comments.create(d, feed, "디").id();
        UUID byE = comments.create(e, feed, "이").id();
        jdbc.update("DELETE FROM notification_outbox WHERE event_id = ?", byE);
        block(a, d);
        jdbc.update("UPDATE notification_outbox SET status = 'CANCELLED' WHERE event_id <> ? AND feed_id = ?",
                byD, feed);

        runWorkerAt(base.plusSeconds(5));

        assertThat(jdbc.queryForObject("""
                SELECT status FROM notification_outbox WHERE event_id = ? AND recipient_user_id = ?
                """, String.class, byD, a)).isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("""
                SELECT status FROM notification_outbox WHERE event_id = ? AND recipient_user_id = ?
                """, String.class, byD, b)).isEqualTo("SENT");
        verify(sender, times(1)).send(any(), any());

        reset(sender);
        UUID later = comments.create(e, feed, "이의 새 댓글").id();
        jdbc.update("UPDATE users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", e);
        runWorkerAt(base.plusSeconds(10));
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ? AND status = 'CANCELLED'",
                later)).isEqualTo(2);
        verify(sender, never()).send(any(), any());
    }

    @Test
    @DisplayName("점유한 묶음 작업이 발송 전에 기한을 넘기면 주기 만료와 같은 경로로 끝내고 OPEN 묶음을 닫는다")
    void expiringClaimedDigestJobClosesOpenDigest() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        JdbcPushDeliveryQueue.Claim claim = queue.claim(base.plusSeconds(601)).orElseThrow();
        Instant expiredAt = base.plus(Duration.ofHours(24)).plusSeconds(601);

        assertThat(queue.expireClaimed(claim, expiredAt)).isTrue();

        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(instant(jdbc.queryForObject("SELECT closed_at FROM like_push_digests WHERE feed_id = ?",
                Timestamp.class, feed))).isEqualTo(expiredAt);
        assertThat(jdbc.queryForMap("SELECT status, last_error_code, updated_at FROM notification_outbox "
                + "WHERE feed_id = ?", feed))
                .containsEntry("status", "FAILED").containsEntry("last_error_code", "RETRY_DEADLINE")
                .satisfies(row -> assertThat(instant(row.get("updated_at"))).isEqualTo(expiredAt));
        assertThat(queue.expireClaimed(claim, expiredAt)).isFalse();
    }

    @Test
    @DisplayName("저장소의 취소 시각과 묶음 종료 시각은 서비스 시계에서 정한다")
    void cancellationTimesComeFromServiceClock() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID comment = UUID.randomUUID();
        comment(feed, member("씨"), comment, base);
        jdbc.update("""
                INSERT INTO notification_outbox (id, event_id, event_type, feed_id, recipient_user_id,
                    push_registration_id, available_at, deadline_base_at)
                SELECT gen_random_uuid(), ?, 'COMMENT_CREATED', ?, r.user_id, r.id, ?, ?
                FROM push_registrations r WHERE r.user_id = ?
                """, comment, feed, time(base), time(base), author);
        Instant cancelledAt = base.plusSeconds(77);
        clock.set(cancelledAt);

        transactions.executeWithoutResult(status -> {
            enabledOutbox.cancelUnsentByComment(comment);
            new JpaFeedPushOutbox(entityManager, events, publicationGuard, jdbc, clock).cancelUnsentByFeed(feed);
        });

        assertThat(jdbc.queryForList("SELECT updated_at FROM notification_outbox WHERE feed_id = ?",
                Timestamp.class, feed)).hasSize(2)
                .allSatisfy(at -> assertThat(at.toInstant()).isEqualTo(cancelledAt));
        assertThat(instant(jdbc.queryForObject("SELECT closed_at FROM like_push_digests WHERE feed_id = ?",
                Timestamp.class, feed))).isEqualTo(cancelledAt);
    }

    @Test
    @DisplayName("댓글 작업의 기한은 피드 게시 시각이 아니라 댓글 시각부터 24시간이다")
    void commentDeadlineStartsAtCommentTime() {
        UUID a = member("에이");
        device(a);
        UUID feed = feed(a, base.minus(Duration.ofDays(30)));
        UUID comment = comments.create(member("디"), feed, "디").id();

        assertThat(queue.claim(base.plusSeconds(5))).get()
                .satisfies(claim -> assertThat(claim.deadlineBaseAt()).isEqualTo(base))
                .satisfies(claim -> assertThat(claim.eventType()).isEqualTo(PushEventType.COMMENT_CREATED));
        jdbc.update("UPDATE notification_outbox SET status = 'PENDING', lock_token = NULL, locked_until = NULL "
                + "WHERE event_id = ?", comment);
        assertThat(queue.claim(base.plus(Duration.ofHours(24)).plusSeconds(1))).isEmpty();
        assertThat(queue.expire(base.plus(Duration.ofHours(24)).plusSeconds(1))).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT last_error_code FROM notification_outbox WHERE event_id = ?",
                String.class, comment)).isEqualTo("RETRY_DEADLINE");
    }

    @Test
    @DisplayName("점유 커밋 뒤 고정 전에 흡수된 좋아요도 그 묶음에 세진다")
    void countsLikeAbsorbedAfterClaimBeforeFixation() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        JdbcPushDeliveryQueue.Claim claim = queue.claim(base.plusSeconds(600)).orElseThrow();

        likeAt(member("씨"), feed, base.plusSeconds(601));

        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", feed)).isEqualTo(1);
        assertThat(fixation.prepare(claim, base.plusSeconds(602)))
                .isEqualTo(LikeDigestFixation.DigestPreparation.READY);
        assertThat(jdbc.queryForObject("SELECT like_count FROM like_push_digests WHERE feed_id = ?",
                Integer.class, feed)).isEqualTo(2);
    }

    @Test
    @DisplayName("고정 트랜잭션이 묶음을 잠그고 있을 때 들어온 좋아요는 기다린 뒤 닫힌 묶음을 보고 새 묶음을 연다")
    void likeWaitingForFixationOpensNextDigest() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        likeAt(b, feed, base);
        UUID first = digestId(feed);
        UUID e = member("이");
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var fixing = executor.submit(() -> transactions.executeWithoutResult(status -> {
                jdbc.queryForList("SELECT id FROM like_push_digests WHERE id = ? FOR NO KEY UPDATE", UUID.class,
                        first);
                locked.countDown();
                awaitLatch(release);
                jdbc.update("UPDATE like_push_digests SET status = 'SENT', like_count = 1, "
                        + "latest_actor_user_id = ?, closed_at = ? WHERE id = ?", b, time(base.plusSeconds(600)), first);
            }));
            awaitLatch(locked);
            clock.set(base.plusSeconds(601));
            var liking = executor.submit(() -> likes.like(e, feed));
            waitForLockWait("like_push_digests");
            release.countDown();
            fixing.get(10, TimeUnit.SECONDS);
            liking.get(10, TimeUnit.SECONDS);
        }

        assertThat(jdbc.queryForObject("SELECT like_count FROM like_push_digests WHERE id = ?", Integer.class, first))
                .isEqualTo(1);
        Map<String, Object> next = jdbc.queryForMap(
                "SELECT * FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'", feed);
        assertThat(instant(next.get("window_started_at"))).isEqualTo(base.plusSeconds(601));
    }

    @Test
    @DisplayName("첫 점유 고정과 기기 등록 해제가 같은 묶음을 동시에 건드려도 묶음부터 잠가 교착 상태 없이 끝난다")
    void fixationAndRegistrationRevokeShareLockOrder() throws Exception {
        UUID author = member("작성자");
        UUID firstDevice = device(author);
        UUID secondDevice = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID digest = digestId(feed);
        jdbc.update("UPDATE notification_outbox SET available_at = ? WHERE event_id = ? AND push_registration_id = ?",
                time(base.plusSeconds(900)), digest, secondDevice);
        JdbcPushDeliveryQueue.Claim claim = queue.claim(base.plusSeconds(600)).orElseThrow();
        assertThat(claim.registrationId()).isEqualTo(firstDevice);

        runConcurrentlyWhileDigestLocked(digest,
                () -> fixation.prepare(claim, base.plusSeconds(600)),
                () -> transactions.executeWithoutResult(status ->
                        cancellation.cancelByRegistration(secondDevice, base.plusSeconds(600))));

        assertThat(digestStatus(feed)).isEqualTo("SENT");
        assertThat(jdbc.queryForObject("SELECT status FROM notification_outbox WHERE push_registration_id = ?",
                String.class, secondDevice)).isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("SELECT status FROM notification_outbox WHERE id = ?", String.class, claim.id()))
                .isEqualTo("PROCESSING");
    }

    @Test
    @DisplayName("피드 삭제와 세션 종료가 같은 묶음을 동시에 건드려도 교착 상태 없이 작업을 취소하고 묶음을 닫는다")
    void feedDeletionAndSessionEndShareLockOrder() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID secondDevice = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID digest = digestId(feed);
        UUID session = jdbc.queryForObject("SELECT session_id FROM push_registrations WHERE id = ?", UUID.class,
                secondDevice);

        runConcurrentlyWhileDigestLocked(digest,
                () -> transactions.executeWithoutResult(status -> feedOutbox.cancelUnsentByFeed(feed)),
                () -> transactions.executeWithoutResult(status ->
                        cancellation.cancelBySession(session, base.plusSeconds(60))));

        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE event_id = ? AND status = 'CANCELLED'",
                digest)).isEqualTo(2);
    }

    @Test
    @DisplayName("묶음 안 좋아요가 고정 전에 모두 취소되면 FCM 없이 SKIPPED로 닫고 두 기기 작업을 모두 취소한다")
    void skipsDigestWhenEveryLikeIsCancelledBeforeFixation() {
        UUID author = member("작성자");
        device(author);
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        likeAt(b, feed, base);
        clock.set(base.plusSeconds(300));
        likes.unlike(b, feed);

        runWorkerAt(base.plusSeconds(600));

        verifyNoSend();
        assertThat(digestStatus(feed)).isEqualTo("SKIPPED");
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ? AND status = 'CANCELLED'", feed))
                .isEqualTo(2);
        assertThat(count("SELECT count(*) FROM notifications WHERE feed_id = ? AND type = 'LIKE'", feed)).isEqualTo(1);
        assertThat(notifications.findAfter(author, Optional.empty(), 50))
                .noneMatch(row -> row.feedId().equals(feed) && row.type() == InAppNotificationRecorder.Type.LIKE);
    }

    @Test
    @DisplayName("고정 전에 일부 좋아요만 취소되면 남은 개수와 남은 좋아요의 작성자로 보낸다")
    void sendsRemainingCountWhenSomeLikesAreCancelledBeforeFixation() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        UUID c = member("씨");
        likeAt(b, feed, base);
        likeAt(c, feed, base.plusSeconds(180));
        clock.set(base.plusSeconds(480));
        likes.unlike(c, feed);

        runWorkerAt(base.plusSeconds(600));

        Map<String, Object> digest = jdbc.queryForMap("SELECT * FROM like_push_digests WHERE feed_id = ?", feed);
        assertThat(digest.get("like_count")).isEqualTo(1);
        assertThat(digest.get("latest_actor_user_id")).isEqualTo(b);
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(any(), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo("비님이 좋아요를 눌렀어요.");
        assertThat(sent.getValue().data()).containsEntry("likeCount", "1");
    }

    @Test
    @DisplayName("좋아요 뒤 바로 취소를 창마다 반복하면 창마다 묶음이 SKIPPED로 닫히고 작업은 모두 취소되며 FCM을 부르지 않는다")
    void repeatedLikeToggleNeverSendsPush() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");

        for (int window = 0; window < 3; window++) {
            Instant start = base.plusSeconds(600L * window);
            runWorkerAt(start);
            likeAt(b, feed, start);
            clock.set(start.plusSeconds(5));
            likes.unlike(b, feed);
        }
        runWorkerAt(base.plusSeconds(1800));

        verifyNoSend();
        assertThat(jdbc.queryForList("SELECT status FROM like_push_digests WHERE feed_id = ?", String.class, feed))
                .hasSize(3).containsOnly("SKIPPED");
        assertThat(jdbc.queryForList("SELECT status FROM notification_outbox WHERE feed_id = ?", String.class, feed))
                .hasSize(3).containsOnly("CANCELLED");
        assertThat(count("SELECT count(*) FROM notifications WHERE feed_id = ? AND type = 'LIKE'", feed)).isEqualTo(3);
        assertThat(notifications.findAfter(author, Optional.empty(), 50))
                .noneMatch(row -> row.feedId().equals(feed) && row.type() == InAppNotificationRecorder.Type.LIKE);
        assertThat(count("SELECT count(*) FROM feed_likes WHERE feed_id = ?", feed)).isZero();
    }

    @Test
    @DisplayName("차단 관계 회원의 좋아요는 빼고 계정 정지 회원의 좋아요는 세며 차단 저장은 LIKE_DIGEST 작업을 취소하지 않는다")
    void countsSuspendedMemberLikesAndKeepsDigestJobsOnBlock() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        UUID c = member("씨");
        UUID g = member("지");
        likeAt(b, feed, base);
        likeAt(c, feed, base.plusSeconds(120));
        likeAt(g, feed, base.plusSeconds(240));
        restrict("USER", g);
        block(author, c);
        int cancelled = transactions.execute(status -> feedOutbox.cancelUnsentBetweenUsers(author, c));

        assertThat(cancelled).isZero();
        assertThat(jdbc.queryForList("SELECT status FROM notification_outbox WHERE feed_id = ?", String.class, feed))
                .containsExactly("PENDING");

        runWorkerAt(base.plusSeconds(600));

        Map<String, Object> digest = jdbc.queryForMap("SELECT * FROM like_push_digests WHERE feed_id = ?", feed);
        assertThat(digest.get("like_count")).isEqualTo(2);
        assertThat(digest.get("latest_actor_user_id")).isEqualTo(g);
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(any(), sent.capture());
        assertThat(sent.getValue().body()).isEqualTo("지님 외 1명이 좋아요를 눌렀어요.");
        assertThat(sent.getValue().data()).containsEntry("likeCount", "2");
    }

    @Test
    @DisplayName("고정된 작성자가 고정 뒤 수신자와 차단 관계가 되면 개수는 그대로 두고 닉네임 없이 인원만 보낸다")
    void sendsWithoutNicknameWhenRecipientBlocksFixedActor() throws Exception {
        UUID author = member("작성자");
        UUID first = device(author);
        UUID second = device(author);
        UUID feed = feed(author, base);
        UUID d = member("디");
        likeAt(member("비"), feed, base);
        likeAt(d, feed, base.plusSeconds(60));
        UUID digest = digestId(feed);
        jdbc.update("UPDATE notification_outbox SET available_at = ? WHERE event_id = ? AND push_registration_id <> ?",
                time(base.plusSeconds(700)), digest, first);
        runWorkerAt(base.plusSeconds(600));
        block(author, d);

        runWorkerAt(base.plusSeconds(700));

        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender, times(2)).send(any(), sent.capture());
        assertThat(sent.getAllValues().get(0).body()).isEqualTo("디님 외 1명이 좋아요를 눌렀어요.");
        assertThat(sent.getAllValues().get(1).body()).isEqualTo("2명이 좋아요를 눌렀어요.");
        assertThat(sent.getAllValues().get(1).data()).containsEntry("likeCount", "2");
        assertThat(jdbc.queryForObject("SELECT status FROM notification_outbox WHERE push_registration_id = ?",
                String.class, second)).isEqualTo("SENT");
        assertThat(jdbc.queryForObject("SELECT latest_actor_user_id FROM like_push_digests WHERE id = ?", UUID.class,
                digest)).isEqualTo(d);
    }

    @Test
    @DisplayName("예약 뒤 관리자가 댓글을 제한하면 발송 직전 재검사에서 그 댓글 작업을 취소한다")
    void cancelsCommentPushWhenCommentIsModeratedBeforeSending() {
        UUID a = member("에이");
        device(a);
        UUID feed = feed(a, base);
        UUID comment = comments.create(member("디"), feed, "디").id();
        restrict("COMMENT", comment);

        runWorkerAt(base.plusSeconds(5));

        verifyNoSend();
        assertThat(jdbc.queryForObject("SELECT status FROM notification_outbox WHERE event_id = ?", String.class,
                comment)).isEqualTo("CANCELLED");
    }

    @Test
    @DisplayName("계정 정지 회원의 기존 댓글도 참여 판정에 써서 인앱과 기기별 댓글 푸시를 예약한다")
    void suspendedParticipantStillReceivesThreadNotification() {
        UUID a = member("에이");
        UUID b = member("비");
        UUID c = member("씨");
        UUID d = member("디");
        device(a);
        device(b);
        device(c);
        UUID feed = feed(a, base);
        comments.create(b, feed, "비");
        comments.create(c, feed, "씨");
        restrict("USER", b);

        UUID comment = comments.create(d, feed, "디").id();

        assertThat(jdbc.queryForList("SELECT recipient_user_id FROM notifications WHERE source_action_id = ?",
                UUID.class, comment)).containsExactlyInAnyOrder(a, b, c);
        assertThat(jdbc.queryForList("""
                SELECT recipient_user_id FROM notification_outbox
                WHERE event_id = ? AND event_type = 'COMMENT_CREATED'
                """, UUID.class, comment)).containsExactlyInAnyOrder(a, b, c);
    }

    @Test
    @DisplayName("재시도 기한이 지난 작업만 남은 묶음에는 새 좋아요를 흡수하지 않고 닫은 뒤 새 묶음을 연다")
    void opensNewDigestWhenOpenDigestOnlyHasExpiredJobs() {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID expired = digestId(feed);
        // 워커가 하루 넘게 멈춰 기한이 지난 작업이 PENDING으로 남은 상태다.
        Instant late = base.plus(Duration.ofHours(25));

        likeAt(member("씨"), feed, late);

        assertThat(jdbc.queryForObject("SELECT status FROM like_push_digests WHERE id = ?", String.class, expired))
                .isEqualTo("SKIPPED");
        assertThat(jdbc.queryForList("SELECT id FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'",
                UUID.class, feed)).hasSize(1).doesNotContain(expired);
        assertThat(jdbc.queryForObject("""
                SELECT window_started_at FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'
                """, OffsetDateTime.class, feed).toInstant()).isEqualTo(late);
    }

    @Test
    @DisplayName("묶음 잠금을 기다리는 동안 기한이 지나면 잠금 뒤 현재 시각으로 판단해 흡수하지 않는다")
    void checksDigestDeadlineWithTimeAfterLockWait() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID expired = digestId(feed);
        Instant deadline = base.plus(Duration.ofMinutes(10)).plus(Duration.ofHours(24));
        Instant likedAt = deadline.minusSeconds(1);
        clock.set(likedAt);
        AtomicInteger schedulerPid = new AtomicInteger();

        LikeDigestScheduleResult result;
        try (var executor = Executors.newSingleThreadExecutor()) {
            List<Future<LikeDigestScheduleResult>> scheduling = new ArrayList<>();
            // 다른 트랜잭션이 열린 묶음을 잠근 동안 좋아요 예약이 기다리게 하고, 그 사이 기한을 넘긴다.
            transactions.executeWithoutResult(status -> {
                jdbc.queryForList("SELECT id FROM like_push_digests WHERE id = ? FOR NO KEY UPDATE", UUID.class,
                        expired);
                scheduling.add(executor.submit(() -> transactions.execute(inner -> {
                    schedulerPid.set(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class));
                    return enabledOutbox.scheduleLikeDigest(new LikeDigestRequest(feed, author, likedAt));
                })));
                waitForUngrantedLock(schedulerPid);
                clock.set(deadline.plusSeconds(1));
            });
            result = scheduling.getFirst().get(10, TimeUnit.SECONDS);
        }

        assertThat(result).isEqualTo(LikeDigestScheduleResult.CREATED);
        assertThat(jdbc.queryForObject("SELECT status FROM like_push_digests WHERE id = ?", String.class, expired))
                .isEqualTo("SKIPPED");
        assertThat(jdbc.queryForObject("""
                SELECT window_started_at FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'
                """, OffsetDateTime.class, feed).toInstant()).isEqualTo(likedAt);
    }

    @Test
    @DisplayName("묶음을 연 뒤 등록한 기기에는 그 묶음 작업을 추가하지 않고 창 안의 좋아요는 흡수한다")
    void doesNotAddJobForDeviceRegisteredAfterDigestOpened() {
        UUID author = member("작성자");
        UUID first = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        UUID digest = digestId(feed);
        clock.set(base.plusSeconds(180));
        device(author);

        likeAt(member("씨"), feed, base.plusSeconds(240));
        LikeDigestScheduleResult absorbed = transactions.execute(status ->
                enabledOutbox.scheduleLikeDigest(new LikeDigestRequest(feed, author, base.plusSeconds(250))));

        assertThat(absorbed).isEqualTo(LikeDigestScheduleResult.ABSORBED);
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", feed)).isEqualTo(1);
        assertThat(jdbc.queryForList("""
                SELECT push_registration_id FROM notification_outbox
                WHERE event_id = ? AND event_type = 'LIKE_DIGEST'
                """, UUID.class, digest)).containsExactly(first);
    }

    @Test
    @DisplayName("고정 뒤 FCM이 UNREGISTERED를 돌려주면 기존처럼 등록을 해제하고 작업을 취소하되 SENT 묶음은 되돌리지 않는다")
    void keepsSentDigestWhenFcmReturnsUnregistered() throws Exception {
        UUID author = member("작성자");
        UUID registration = device(author);
        UUID feed = feed(author, base);
        likeAt(member("비"), feed, base);
        likeAt(member("씨"), feed, base.plusSeconds(60));
        FirebaseMessagingException unregistered = mock(FirebaseMessagingException.class);
        when(unregistered.getMessagingErrorCode()).thenReturn(MessagingErrorCode.UNREGISTERED);
        when(unregistered.getErrorCode()).thenReturn(ErrorCode.NOT_FOUND);
        when(sender.send(any(), any())).thenThrow(unregistered);

        runWorkerAt(base.plusSeconds(600));

        Map<String, Object> digest = jdbc.queryForMap("SELECT * FROM like_push_digests WHERE feed_id = ?", feed);
        assertThat(digest.get("status")).isEqualTo("SENT");
        assertThat(digest.get("like_count")).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT status FROM notification_outbox WHERE feed_id = ?", String.class, feed))
                .isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("SELECT revoked_at IS NOT NULL FROM push_registrations WHERE id = ?",
                Boolean.class, registration)).isTrue();
    }

    @Test
    @DisplayName("수신자가 탈퇴하면 그 회원 대상의 댓글, 좋아요 묶음 작업과 묶음 행이 함께 지워진다")
    void withdrawalOfRecipientDeletesJobsAndDigests() {
        UUID a = member("에이");
        device(a);
        UUID feed = feed(a, base);
        comments.create(member("비"), feed, "비");
        likeAt(member("씨"), feed, base);
        assertThat(jdbc.queryForList("SELECT event_type FROM notification_outbox WHERE recipient_user_id = ?",
                String.class, a)).containsExactlyInAnyOrder("COMMENT_CREATED", "LIKE_DIGEST");
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE recipient_user_id = ?", a)).isEqualTo(1);

        jdbc.update("DELETE FROM users WHERE id = ?", a);

        assertThat(count("SELECT count(*) FROM notification_outbox WHERE recipient_user_id = ?", a)).isZero();
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE recipient_user_id = ?", a)).isZero();
    }

    @Test
    @DisplayName("좋아요가 교착 상태로 중단되면 전체를 다시 실행하고 탈퇴가 먼저 커밋됐으면 404이며 중단된 시도의 행은 남지 않는다")
    void retriesLikeAfterDeadlockWithWithdrawal() throws Exception {
        UUID author = member("작성자");
        device(author);
        UUID feed = feed(author, base);
        UUID b = member("비");
        AtomicInteger attempts = new AtomicInteger();
        // 탈퇴 트랜잭션 연결의 backend pid. 다른 연결의 잠금 대기를 탈퇴 대기로 오인하지 않게 한다.
        AtomicInteger withdrawalPid = new AtomicInteger();
        try (var executor = Executors.newSingleThreadExecutor()) {
            List<Future<?>> withdrawal = new ArrayList<>();
            FeedInteractionPort pausing = new FeedInteractionPort() {
                @Override
                public Target lockActive(UUID feedId) {
                    return feedInteractionPort.lockActive(feedId);
                }

                @Override
                public Target lockActiveForInteraction(UUID feedId, UUID actorId) {
                    boolean first = attempts.incrementAndGet() == 1;
                    Target target = feedInteractionPort.lockActiveForInteraction(feedId, actorId);
                    if (first) {
                        // 피드를 잠근 좋아요가 수신자 행을 기다리게 되면 먼저 교착을 감지해 중단되게 한다.
                        jdbc.execute("SET LOCAL deadlock_timeout = '50ms'");
                        withdrawal.add(executor.submit(() -> transactions.executeWithoutResult(status -> {
                            jdbc.execute("SET LOCAL deadlock_timeout = '10s'");
                            withdrawalPid.set(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class));
                            jdbc.update("DELETE FROM users WHERE id = ?", author);
                        })));
                        waitForUngrantedLock(withdrawalPid);
                    }
                    return target;
                }

                @Override
                public Counts adjustCounter(UUID feedId, CounterKind kind, CounterChange change) {
                    return feedInteractionPort.adjustCounter(feedId, kind, change);
                }
            };
            FeedLikeService deadlocking = new FeedLikeService(pausing, feedLikeRepository, recorder, enabledOutbox,
                    retrying, clock);

            assertThatThrownBy(() -> deadlocking.like(b, feed)).isInstanceOf(FeedNotFoundException.class);
            withdrawal.getFirst().get(10, TimeUnit.SECONDS);
        }

        assertThat(attempts).hasValue(2);
        assertThat(count("SELECT count(*) FROM users WHERE id = ?", author)).isZero();
        assertThat(count("SELECT count(*) FROM feed_likes WHERE user_id = ?", b)).isZero();
        assertThat(count("SELECT count(*) FROM notifications WHERE actor_user_id = ?", b)).isZero();
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ? OR recipient_user_id = ?",
                feed, author)).isZero();
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ? OR recipient_user_id = ?",
                feed, author)).isZero();
    }

    @Test
    @DisplayName("좋아요가 없는 피드에는 묶음도 작업도 FCM 호출도 없고 같은 수신자의 좋아요 받은 피드에만 묶음이 생긴다")
    void noDigestWithoutLikes() throws Exception {
        UUID author = member("작성자");
        UUID device = device(author);
        UUID feed = feed(author, base);
        UUID liked = feed(author, base);
        likeAt(member("비"), liked, base);

        runWorkerAt(base.plusSeconds(600));
        runWorkerAt(base.plus(Duration.ofHours(2)));

        // 대조군: 같은 수신자의 좋아요 받은 피드에는 묶음과 FCM 호출이 생긴다.
        assertThat(jdbc.queryForList("SELECT status FROM like_push_digests WHERE feed_id = ?", String.class, liked))
                .containsExactly("SENT");
        ArgumentCaptor<PushMessage> sent = ArgumentCaptor.forClass(PushMessage.class);
        verify(sender).send(any(), sent.capture());
        assertThat(sent.getValue().data()).containsEntry("feedId", liked.toString());
        assertThat(jdbc.queryForList("SELECT feed_id FROM notification_outbox WHERE push_registration_id = ?",
                UUID.class, device)).containsExactly(liked);
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", feed)).isZero();
        assertThat(count("SELECT count(*) FROM notification_outbox WHERE feed_id = ?", feed)).isZero();
    }

    @Test
    @DisplayName("한 수신자의 여러 피드와 같은 피드의 다른 시간대 묶음은 상한 없이 각각 새로 예약한다")
    void createsDigestPerFeedAndWindowWithoutRecipientLimit() {
        UUID author = member("작성자");
        device(author);
        List<UUID> feeds = new ArrayList<>();
        for (int index = 0; index < 6; index++) {
            feeds.add(feed(author, base));
        }
        for (int index = 0; index < feeds.size(); index++) {
            likeAt(member("비" + index), feeds.get(index), base.plusSeconds(index));
        }
        runWorkerAt(base.plusSeconds(610));
        likeAt(member("씨"), feeds.getFirst(), base.plus(Duration.ofHours(5)));
        runWorkerAt(base.plus(Duration.ofHours(5)).plusSeconds(600));

        verifySendCount(7);
        assertThat(jdbc.queryForList("SELECT status FROM like_push_digests WHERE recipient_user_id = ?", String.class,
                author)).hasSize(7).containsOnly("SENT");
        assertThat(count("SELECT count(*) FROM like_push_digests WHERE feed_id = ?", feeds.getFirst())).isEqualTo(2);
        // 묶음마다 새로 예약(CREATED)되어 작업이 하나씩 붙었는지 확인한다. 흡수(ABSORBED)였다면 묶음 수가 줄어든다.
        assertThat(jdbc.queryForList("""
                SELECT count(o.id) FROM like_push_digests g
                LEFT JOIN notification_outbox o ON o.event_id = g.id AND o.event_type = 'LIKE_DIGEST'
                WHERE g.recipient_user_id = ? GROUP BY g.id
                """, Long.class, author)).hasSize(7).containsOnly(1L);
    }

    private void verifySendCount(int expected) {
        try {
            verify(sender, times(expected)).send(any(), any());
        } catch (FirebaseMessagingException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private void verifyNoSend() {
        try {
            verify(sender, never()).send(any(), any());
        } catch (FirebaseMessagingException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private void restrict(String targetType, UUID targetId) {
        jdbc.update("""
                INSERT INTO moderation_states (target_type, target_id, restricted, version, reason, changed_at)
                VALUES (?, ?, TRUE, 1, '테스트', CURRENT_TIMESTAMP)
                """, targetType, targetId);
        restrictions.add(new Object[] {targetType, targetId});
    }

    // 묶음 행을 잠근 채 두 작업을 시작해 둘 다 묶음 잠금을 기다리게 한 뒤 놓아준다.
    private void runConcurrentlyWhileDigestLocked(UUID digest, Runnable first, Runnable second) throws Exception {
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(3)) {
            var holder = executor.submit(() -> transactions.executeWithoutResult(status -> {
                jdbc.queryForList("SELECT id FROM like_push_digests WHERE id = ? FOR NO KEY UPDATE", UUID.class,
                        digest);
                locked.countDown();
                awaitLatch(release);
            }));
            awaitLatch(locked);
            var one = executor.submit(first);
            var two = executor.submit(second);
            waitForLockWaiters("like_push_digests", 2);
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            one.get(10, TimeUnit.SECONDS);
            two.get(10, TimeUnit.SECONDS);
        }
    }

    // 서버 측 준비문은 pg_stat_activity의 query가 비어 보일 수 있어, 허가되지 않은 잠금으로 대기를 확인한다.
    // 지정한 연결(pid)의 대기만 확인해 같은 DB의 다른 짧은 잠금 대기에 속지 않는다.
    private void waitForUngrantedLock(AtomicInteger pid) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            int target = pid.get();
            Integer waiting = target == 0 ? null : jdbc.queryForObject(
                    "SELECT count(*) FROM pg_locks WHERE pid = ? AND NOT granted", Integer.class, target);
            if (waiting != null && waiting > 0) {
                return;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(exception);
            }
        }
        throw new IllegalStateException("잠금 대기를 확인하지 못했습니다.");
    }

    private void waitForLockWait(String table) throws InterruptedException {
        waitForLockWaiters(table, 1);
    }

    private void waitForLockWaiters(String table, int expected) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            Integer waiting = jdbc.queryForObject("""
                    SELECT count(*) FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND datname = current_database() AND query LIKE ?
                    """, Integer.class, "%" + table + "%");
            if (waiting != null && waiting >= expected) {
                return;
            }
            Thread.sleep(20);
        }
        throw new IllegalStateException("잠금 대기를 확인하지 못했습니다.");
    }

    private static void awaitLatch(CountDownLatch latch) {
        try {
            if (!latch.await(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("동시 트랜잭션 대기 시간 초과");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(exception);
        }
    }

    private void likeAt(UUID user, UUID feed, Instant at) {
        clock.set(at);
        likes.like(user, feed);
    }

    private void runWorkerAt(Instant at) {
        clock.set(at);
        new FeedPushDeliveryWorker(queue, sender, fixation, nicknameReader, clock, mock(ThreadPoolTaskScheduler.class),
                new PushWorkerProperties(null))
                .runBatch();
    }

    private UUID member(String nickname) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name, nickname, profile_image_code) VALUES (?, ?, ?, 1)",
                id, "반응푸시", "반응" + id.toString().substring(0, 8));
        // 다음 INSERT가 실패해도 tearDown이 지우도록 회원 행을 만든 직후 등록한다.
        users.add(id);
        jdbc.update("INSERT INTO oauth_accounts (user_id, provider, provider_subject) VALUES (?, 'KAKAO', ?)",
                id, id.toString());
        nicknames.put(id, nickname);
        return id;
    }

    private UUID device(UUID user) {
        UUID session = UUID.randomUUID();
        UUID registration = UUID.randomUUID();
        jdbc.update("INSERT INTO auth_sessions (id, user_id) VALUES (?, ?)", session, user);
        jdbc.update("""
                INSERT INTO refresh_tokens (user_id, token_hash, expires_at, session_id)
                VALUES (?, ?, CURRENT_TIMESTAMP + INTERVAL '30 days', ?)
                """, user, UUID.randomUUID().toString().replace("-", "").repeat(2), session);
        jdbc.update("""
                INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id)
                VALUES (?, ?, ?, ?, ?)
                """, registration, user, UUID.randomUUID(), "FID-" + registration, session);
        return registration;
    }

    private UUID feed(UUID author, Instant publishedAt) {
        UUID diary = UUID.randomUUID();
        UUID feed = UUID.randomUUID();
        jdbc.update("INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES (?, ?, CURRENT_DATE, '일기')",
                diary, author);
        jdbc.update("INSERT INTO feeds (id, diary_id, category_id, published_at) VALUES (?, ?, "
                + "(SELECT id FROM categories WHERE name = '일상'), ?)", feed, diary, time(publishedAt));
        return feed;
    }

    private void comment(UUID feed, UUID author, UUID id, Instant at) {
        jdbc.update("INSERT INTO comments (id, feed_id, author_id, content, created_at) VALUES (?, ?, ?, '댓글', ?)",
                id, feed, author, time(at));
    }

    private void block(UUID blocker, UUID blocked) {
        jdbc.update("INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)",
                UUID.randomUUID(), blocker, blocked);
    }

    private UUID digestId(UUID feed) {
        return jdbc.queryForObject("SELECT id FROM like_push_digests WHERE feed_id = ? AND status = 'OPEN'",
                UUID.class, feed);
    }

    private String digestStatus(UUID feed) {
        return jdbc.queryForObject("SELECT status FROM like_push_digests WHERE feed_id = ?", String.class, feed);
    }

    private int count(String sql, Object... arguments) {
        return jdbc.queryForObject(sql, Integer.class, arguments);
    }

    private static Instant instant(Object value) {
        if (value instanceof Timestamp timestamp) {
            return timestamp.toInstant();
        }
        return ((OffsetDateTime) value).toInstant();
    }

    private static Timestamp time(Instant instant) {
        return Timestamp.from(instant);
    }

    private static final class MutableClock extends Clock {
        private volatile Instant now = Instant.EPOCH;

        void set(Instant instant) {
            now = instant;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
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
