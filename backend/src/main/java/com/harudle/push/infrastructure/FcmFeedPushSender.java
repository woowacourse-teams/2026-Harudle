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
        return messaging.send(build(fid, message));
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
        long ttlMillis = Math.max(0, Duration.between(clock.instant(), profile.expiresAt()).toMillis());
        builder.setAndroidConfig(AndroidConfig.builder().setTtl(ttlMillis).build());
        ApsAlert alert = ApsAlert.builder().setTitle(message.title()).setBody(message.body()).build();
        builder.setApnsConfig(ApnsConfig.builder()
                .putHeader("apns-expiration", Long.toString(profile.expiresAt().getEpochSecond()))
                .setAps(Aps.builder().setAlert(alert).build())
                .build());
    }

    private WebpushConfig webpush(PushMessage message, FeedDestination feed) {
        WebpushConfig.Builder builder = WebpushConfig.builder().putHeader("TTL", WEB_TTL_SECONDS)
                .setNotification(WebpushNotification.builder().setTitle(message.title()).setBody(message.body())
                        .setTag(message.eventId().toString()).build());
        URI link = feedUrls.shareUrl(feed.feedId());
        if ("https".equalsIgnoreCase(link.getScheme())) {
            builder.setFcmOptions(WebpushFcmOptions.builder().setLink(link.toString()).build());
        }
        return builder.build();
    }
}
