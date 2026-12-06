package com.harudle.push.infrastructure;

import com.google.firebase.messaging.AndroidConfig;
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
import com.harudle.push.infrastructure.PushMessage.FeedDestination;
import com.harudle.push.infrastructure.PushMessage.ProfileDestination;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * 피드와 팔로우 푸시에 사용한다. 모든 메시지는 기기가 표시할 제목과 본문을 포함한다.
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
        if (message.destination() instanceof ProfileDestination profile
                && !clock.instant().isBefore(profile.expiresAt())) {
            throw new DeadlineExceededException();
        }
        return messaging.send(request);
    }

    private Message build(String fid, PushMessage message) {
        Message.Builder builder = Message.builder().setFid(fid)
                .setNotification(Notification.builder().setTitle(message.title()).setBody(message.body()).build())
                .putAllData(message.data());
        switch (message.destination()) {
            case FeedDestination feed -> builder.setWebpushConfig(webpush(message, feed));
            case ProfileDestination profile -> addFollowExpiration(builder, message, profile);
        }
        return builder.build();
    }

    private void addFollowExpiration(Message.Builder builder, PushMessage message, ProfileDestination profile) {
        Instant expiresAt = profile.expiresAt();
        long ttlSeconds = Math.max(0, Duration.between(clock.instant(), expiresAt).toSeconds());
        builder.setAndroidConfig(AndroidConfig.builder().setTtl(Duration.ofSeconds(ttlSeconds).toMillis()).build());
        builder.setWebpushConfig(webpushBuilder(message, Long.toString(ttlSeconds)).build());
        // 전달 가능 시간이 1초 미만이면 세 플랫폼 모두 기기 재연결을 기다리지 않는다.
        String apnsExpiration = ttlSeconds == 0 ? "0" : Long.toString(expiresAt.getEpochSecond());
        ApsAlert alert = ApsAlert.builder().setTitle(message.title()).setBody(message.body()).build();
        builder.setApnsConfig(ApnsConfig.builder()
                .putHeader("apns-expiration", apnsExpiration)
                .setAps(Aps.builder().setAlert(alert).build())
                .build());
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
