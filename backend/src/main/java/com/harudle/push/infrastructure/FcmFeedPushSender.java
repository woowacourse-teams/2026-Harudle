package com.harudle.push.infrastructure;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.Notification;
import com.google.firebase.messaging.WebpushConfig;
import com.google.firebase.messaging.WebpushFcmOptions;
import com.google.firebase.messaging.WebpushNotification;
import com.harudle.feed.configuration.FeedUrlProperties;
import java.net.URI;

/**
 * 새 피드, 댓글, 좋아요 묶음 푸시를 같은 구조로 보낸다. 클라이언트는 notification 블록을 그대로 표시하므로
 * 모든 메시지에 제목과 본문을 넣는다(data 전용 메시지 금지).
 */
class FcmFeedPushSender implements PushSender {

    private static final String WEB_TTL_SECONDS = "604800";

    private final FirebaseMessaging messaging;
    private final FeedUrlProperties feedUrls;

    FcmFeedPushSender(FirebaseMessaging messaging, FeedUrlProperties feedUrls) {
        this.messaging = messaging;
        this.feedUrls = feedUrls;
    }

    @Override
    public String send(String fid, PushMessage message) throws FirebaseMessagingException {
        return messaging.send(build(fid, message));
    }

    private Message build(String fid, PushMessage message) {
        return Message.builder().setFid(fid)
                .setNotification(Notification.builder().setTitle(message.title()).setBody(message.body()).build())
                .putAllData(message.data())
                .setWebpushConfig(webpush(message)).build();
    }

    private WebpushConfig webpush(PushMessage message) {
        WebpushConfig.Builder builder = WebpushConfig.builder().putHeader("TTL", WEB_TTL_SECONDS)
                .setNotification(WebpushNotification.builder().setTitle(message.title()).setBody(message.body())
                        .setTag(message.eventId().toString()).build());
        URI link = feedUrls.shareUrl(message.feedId());
        if ("https".equalsIgnoreCase(link.getScheme())) {
            builder.setFcmOptions(WebpushFcmOptions.builder().setLink(link.toString()).build());
        }
        return builder.build();
    }
}
