package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.Message;
import com.harudle.feed.configuration.FeedUrlProperties;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

class FcmFeedPushSenderTest {

    private static final Instant NOW = Instant.parse("2026-10-14T10:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    @Test
    @DisplayName("FID로 보낸 웹 푸시에 이벤트 정보, 7일 TTL, 중복 교체 tag와 피드 링크를 담는다")
    void sendsFeedNotificationToFid() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        when(messaging.send(any(Message.class))).thenReturn("accepted-message-id");
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        UUID eventId = UUID.randomUUID();
        UUID feedId = UUID.randomUUID();

        assertThat(sender.send("FID-1", PushMessageComposer.feedPublished(eventId, feedId)))
                .isEqualTo("accepted-message-id");

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Message message = captured.getValue();
        assertThat(ReflectionTestUtils.getField(message, "fid")).isEqualTo("FID-1");
        assertThat(ReflectionTestUtils.getField(message, "token")).isNull();
        assertThat(ReflectionTestUtils.getField(message, "androidConfig")).isNull();
        assertThat(ReflectionTestUtils.getField(message, "apnsConfig")).isNull();
        assertThat(ReflectionTestUtils.getField(message, "data")).isEqualTo(Map.of(
                "eventId", eventId.toString(), "type", "FEED_PUBLISHED", "feedId", feedId.toString()));
        Object notification = ReflectionTestUtils.getField(message, "notification");
        assertThat(ReflectionTestUtils.getField(notification, "title")).isEqualTo("새 만화가 올라왔어요");
        assertThat(ReflectionTestUtils.getField(notification, "body")).isEqualTo("새 피드를 확인해 보세요.");

        Object webpush = ReflectionTestUtils.getField(message, "webpushConfig");
        assertThat(ReflectionTestUtils.getField(webpush, "headers"))
                .isEqualTo(Map.of("TTL", "604800"));
        Map<?, ?> webNotification = (Map<?, ?>) ReflectionTestUtils.getField(webpush, "notification");
        assertThat(webNotification.get("tag")).isEqualTo(eventId.toString());
        Object options = ReflectionTestUtils.getField(webpush, "fcmOptions");
        assertThat(ReflectionTestUtils.getField(options, "link"))
                .isEqualTo("https://www.harudle.com/feeds/" + feedId);
    }

    @Test
    @DisplayName("HTTP 로컬 주소에서는 FCM이 요구하는 HTTPS 클릭 링크를 보내지 않는다")
    void omitsInsecureLocalLink() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("http://localhost:5173/feeds")), CLOCK);

        sender.send("FID-1", PushMessageComposer.feedPublished(UUID.randomUUID(), UUID.randomUUID()));

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Object webpush = ReflectionTestUtils.getField(captured.getValue(), "webpushConfig");
        assertThat(ReflectionTestUtils.getField(webpush, "fcmOptions")).isNull();
    }

    @Test
    @DisplayName("댓글과 좋아요 묶음도 notification 블록과 웹 알림에 같은 제목과 본문을 넣고 data를 그대로 보낸다")
    void sendsReactionNotificationWithTitleBodyAndData() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        UUID digestId = UUID.randomUUID();
        UUID feedId = UUID.randomUUID();
        PushMessage like = PushMessageComposer.compose(PushEventType.LIKE_DIGEST, digestId, feedId,
                new JdbcPushDeliveryQueue.LikeDigestContent(3, UUID.randomUUID(), true), "하루");

        sender.send("FID-1", like);

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Message message = captured.getValue();
        assertThat(ReflectionTestUtils.getField(message, "data")).isEqualTo(Map.of("eventId", digestId.toString(),
                "type", "LIKE_DIGEST", "feedId", feedId.toString(), "likeCount", "3"));
        Object notification = ReflectionTestUtils.getField(message, "notification");
        assertThat(ReflectionTestUtils.getField(notification, "title")).isEqualTo("내 만화에 좋아요가 도착했어요");
        assertThat(ReflectionTestUtils.getField(notification, "body")).isEqualTo("하루님 외 2명이 좋아요를 눌렀어요.");
        Object webpush = ReflectionTestUtils.getField(message, "webpushConfig");
        Map<?, ?> webNotification = (Map<?, ?>) ReflectionTestUtils.getField(webpush, "notification");
        assertThat(webNotification.get("title")).isEqualTo("내 만화에 좋아요가 도착했어요");
        assertThat(webNotification.get("body")).isEqualTo("하루님 외 2명이 좋아요를 눌렀어요.");
        assertThat(webNotification.get("tag")).isEqualTo(digestId.toString());
    }

    @Test
    @DisplayName("팔로우 푸시는 기존 FID로 회원 ID를 보내며 모든 플랫폼에 전달 기한을 설정한다")
    void sendsFollowNotificationWithProfileDestination() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        UUID eventId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        Instant expiresAt = NOW.plusSeconds(120);
        PushMessage notification = PushMessageComposer.compose(PushEventType.FOLLOW_CREATED, eventId, null,
                new JdbcPushDeliveryQueue.FollowContent(actorId, recipientId, "하루", expiresAt), null);

        sender.send("FID-1", notification);

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Message message = captured.getValue();
        assertThat(notification.destination()).isEqualTo(new PushMessage.ProfileDestination(actorId, expiresAt));
        assertThat(ReflectionTestUtils.getField(message, "fid")).isEqualTo("FID-1");
        assertThat(ReflectionTestUtils.getField(message, "data")).isEqualTo(Map.of(
                "type", "FOLLOW_CREATED", "eventId", eventId.toString(),
                "actorUserId", actorId.toString(), "recipientUserId", recipientId.toString()));
        assertThat(ReflectionTestUtils.getField(message, "notification")).satisfies(payload -> {
            assertThat(ReflectionTestUtils.getField(payload, "title")).isEqualTo("새 팔로워가 생겼어요");
            assertThat(ReflectionTestUtils.getField(payload, "body")).isEqualTo("하루님이 팔로우했어요.");
        });
        Object webpush = ReflectionTestUtils.getField(message, "webpushConfig");
        assertThat(ReflectionTestUtils.getField(webpush, "headers")).isEqualTo(Map.of("TTL", "120"));
        Map<?, ?> webNotification = (Map<?, ?>) ReflectionTestUtils.getField(webpush, "notification");
        assertThat(webNotification.get("title")).isEqualTo(notification.title());
        assertThat(webNotification.get("body")).isEqualTo(notification.body());
        assertThat(webNotification.get("tag")).isEqualTo(eventId.toString());
        assertThat(ReflectionTestUtils.getField(webpush, "fcmOptions")).isNull();
        Object android = ReflectionTestUtils.getField(message, "androidConfig");
        assertThat(ReflectionTestUtils.getField(android, "ttl")).isEqualTo("120s");
        Object apns = ReflectionTestUtils.getField(message, "apnsConfig");
        assertThat(ReflectionTestUtils.getField(apns, "headers"))
                .isEqualTo(Map.of("apns-expiration", Long.toString(expiresAt.getEpochSecond())));
        Map<?, ?> apnsPayload = (Map<?, ?>) ReflectionTestUtils.getField(apns, "payload");
        Object alert = ((Map<?, ?>) apnsPayload.get("aps")).get("alert");
        assertThat(ReflectionTestUtils.getField(alert, "title")).isEqualTo(notification.title());
        assertThat(ReflectionTestUtils.getField(alert, "body")).isEqualTo(notification.body());
    }

    @Test
    @DisplayName("팔로우 푸시 메시지를 만드는 동안 기한에 도달하면 FCM을 호출하지 않는다")
    void skipsFollowPushWhenDeadlineEndsDuringMessageConstruction() {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        Instant expiresAt = NOW.plusMillis(500);
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenReturn(NOW, expiresAt);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), clock);
        var content = new JdbcPushDeliveryQueue.FollowContent(UUID.randomUUID(), UUID.randomUUID(), "하루", expiresAt);
        PushMessage message = PushMessageComposer.compose(PushEventType.FOLLOW_CREATED, UUID.randomUUID(),
                null, content, null);

        assertThatThrownBy(() -> sender.send("FID-1", message))
                .isInstanceOf(PushSender.DeadlineExceededException.class);
        verifyNoInteractions(messaging);
    }

    @Test
    @DisplayName("팔로우 푸시 기한이 1초 미만이면 모든 플랫폼에서 기기 재연결을 기다리지 않는다")
    void doesNotBufferFollowPushWithLessThanOneSecondRemaining() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        var content = new JdbcPushDeliveryQueue.FollowContent(UUID.randomUUID(), UUID.randomUUID(),
                "하루", NOW.plusMillis(500));

        sender.send("FID-1", PushMessageComposer.compose(PushEventType.FOLLOW_CREATED, UUID.randomUUID(),
                null, content, null));

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Message message = captured.getValue();
        Object android = ReflectionTestUtils.getField(message, "androidConfig");
        assertThat(ReflectionTestUtils.getField(android, "ttl")).isEqualTo("0s");
        Object webpush = ReflectionTestUtils.getField(message, "webpushConfig");
        assertThat(ReflectionTestUtils.getField(webpush, "headers")).isEqualTo(Map.of("TTL", "0"));
        Object apns = ReflectionTestUtils.getField(message, "apnsConfig");
        assertThat(ReflectionTestUtils.getField(apns, "headers"))
                .isEqualTo(Map.of("apns-expiration", "0"));
    }

    @Test
    @DisplayName("추천 주제 푸시는 모든 플랫폼에 9시 기한을 설정하고 같은 주제의 이전 알림을 대체한다")
    void sendsReplaceableDailyTopicWithDeadline() throws Exception {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        UUID topicId = UUID.randomUUID();
        Instant expiresAt = NOW.plusSeconds(3600);

        sender.send("FID-1", PushMessageComposer.compose(PushEventType.DAILY_TOPIC, topicId, null,
                new JdbcPushDeliveryQueue.DailyTopicContent(LocalDate.of(2026, 10, 14), "문구", expiresAt), null));

        ArgumentCaptor<Message> captured = ArgumentCaptor.forClass(Message.class);
        verify(messaging).send(captured.capture());
        Message message = captured.getValue();
        assertThat(ReflectionTestUtils.getField(message, "data")).isEqualTo(Map.of("type", "DAILY_TOPIC",
                "eventId", topicId.toString(), "topicDate", "2026-10-14"));
        Object android = ReflectionTestUtils.getField(message, "androidConfig");
        assertThat(ReflectionTestUtils.getField(android, "ttl")).isEqualTo("3600s");
        Object androidNotification = ReflectionTestUtils.getField(android, "notification");
        assertThat(ReflectionTestUtils.getField(androidNotification, "tag")).isEqualTo(topicId.toString());
        Object apns = ReflectionTestUtils.getField(message, "apnsConfig");
        assertThat(ReflectionTestUtils.getField(apns, "headers")).isEqualTo(Map.of(
                "apns-expiration", Long.toString(expiresAt.getEpochSecond()), "apns-collapse-id", topicId.toString()));
        Object webpush = ReflectionTestUtils.getField(message, "webpushConfig");
        assertThat(ReflectionTestUtils.getField(webpush, "headers")).isEqualTo(Map.of("TTL", "3600"));
    }

    @Test
    @DisplayName("추천 주제 푸시도 기한이 되면 FCM을 호출하지 않는다")
    void skipsDailyTopicAtDeadline() {
        FirebaseMessaging messaging = mock(FirebaseMessaging.class);
        FcmFeedPushSender sender = new FcmFeedPushSender(messaging,
                new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")), CLOCK);
        PushMessage message = PushMessageComposer.compose(PushEventType.DAILY_TOPIC, UUID.randomUUID(), null,
                new JdbcPushDeliveryQueue.DailyTopicContent(LocalDate.of(2026, 10, 14), "문구", NOW), null);

        assertThatThrownBy(() -> sender.send("FID-1", message))
                .isInstanceOf(PushSender.DeadlineExceededException.class);
        verifyNoInteractions(messaging);
    }
}
