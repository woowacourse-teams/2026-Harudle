package com.harudle.push.infrastructure;

import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.ApnsConfig;
import com.google.firebase.messaging.Aps;
import com.google.firebase.messaging.ApsAlert;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.Notification;
import com.google.firebase.messaging.WebpushConfig;
import com.google.firebase.messaging.WebpushFcmOptions;
import com.google.firebase.messaging.WebpushNotification;
import com.harudle.feed.configuration.FeedUrlProperties;
import com.harudle.push.infrastructure.PushMessage.DiaryWriteDestination;
import com.harudle.push.infrastructure.PushMessage.FeedDestination;
import com.harudle.push.infrastructure.PushMessage.ProfileDestination;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

/**
 * 피드, 팔로우, 추천 주제 푸시에 사용한다. 모든 메시지는 기기가 표시할 제목과 본문을 포함한다.
 */
class FcmFeedPushSender implements PushSender {

    private static final String WEB_TTL_SECONDS = "604800";

    private final FirebaseMessaging messaging;
    private final FeedUrlProperties feedUrls;
    private final Clock clock;

    FcmFeedPushSender(FirebaseMessaging messaging, FeedUrlProperties feedUrls, Clock clock) {
        this.messaging = messaging;
        this.feedUrls = feedUrls;
        this.clock = clock;
    }

    @Override
    public String send(String fid, PushMessage message) throws FirebaseMessagingException {
        Message request = build(fid, message);
        Instant expiresAt = expiresAt(message);
        if (expiresAt != null && !clock.instant().isBefore(expiresAt)) {
            throw new DeadlineExceededException();
        }
        return messaging.send(request);
    }

    private static @Nullable Instant expiresAt(PushMessage message) {
        return switch (message.destination()) {
            case FeedDestination ignored -> null;
            case ProfileDestination profile -> profile.expiresAt();
            case DiaryWriteDestination diaryWrite -> diaryWrite.expiresAt();
        };
    }

    private Message build(String fid, PushMessage message) {
        Message.Builder builder = Message.builder().setFid(fid)
                .setNotification(Notification.builder().setTitle(message.title()).setBody(message.body()).build())
                .putAllData(message.data());
        switch (message.destination()) {
            case FeedDestination feed -> builder.setWebpushConfig(webpush(message, feed));
            case ProfileDestination profile -> addExpiration(builder, message, profile.expiresAt(), false);
            case DiaryWriteDestination diaryWrite -> addExpiration(builder, message, diaryWrite.expiresAt(), true);
        }
        return builder.build();
    }

    /** replaceable이면 같은 이벤트가 두 번 발송돼도 기기에 남은 이전 알림을 대체한다. */
    private void addExpiration(Message.Builder builder, PushMessage message, Instant expiresAt, boolean replaceable) {
        long ttlSeconds = Math.max(0, Duration.between(clock.instant(), expiresAt).toSeconds());
        AndroidConfig.Builder android = AndroidConfig.builder().setTtl(Duration.ofSeconds(ttlSeconds).toMillis());
        builder.setWebpushConfig(webpushBuilder(message, Long.toString(ttlSeconds)).build());
        // 전달 가능 시간이 1초 미만이면 세 플랫폼 모두 기기 재연결을 기다리지 않는다.
        String apnsExpiration = ttlSeconds == 0 ? "0" : Long.toString(expiresAt.getEpochSecond());
        ApsAlert alert = ApsAlert.builder().setTitle(message.title()).setBody(message.body()).build();
        ApnsConfig.Builder apns = ApnsConfig.builder()
                .putHeader("apns-expiration", apnsExpiration)
                .setAps(Aps.builder().setAlert(alert).build());
        if (replaceable) {
            String eventId = message.eventId().toString();
            android.setNotification(AndroidNotification.builder().setTag(eventId).build());
            apns.putHeader("apns-collapse-id", eventId);
        }
        builder.setAndroidConfig(android.build());
        builder.setApnsConfig(apns.build());
    }

    private WebpushConfig webpush(PushMessage message, FeedDestination feed) {
        WebpushConfig.Builder builder = webpushBuilder(message, WEB_TTL_SECONDS);
        URI link = feedUrls.shareUrl(feed.feedId());
        if ("https".equalsIgnoreCase(link.getScheme())) {
            builder.setFcmOptions(WebpushFcmOptions.builder().setLink(link.toString()).build());
        }
        return builder.build();
    }

    private WebpushConfig.Builder webpushBuilder(PushMessage message, String ttlSeconds) {
        return WebpushConfig.builder().putHeader("TTL", ttlSeconds)
                .setNotification(WebpushNotification.builder().setTitle(message.title()).setBody(message.body())
                        .setTag(message.eventId().toString()).build());
    }
}
