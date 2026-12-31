package com.harudle.push.infrastructure;

import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.CommentContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.Content;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.DailyTopicContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.FeedPublishedContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.FollowContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.LikeDigestContent;
import com.harudle.push.infrastructure.PushMessage.DiaryWriteDestination;
import com.harudle.push.infrastructure.PushMessage.FeedDestination;
import com.harudle.push.infrastructure.PushMessage.ProfileDestination;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 이벤트 종류별 푸시 문구를 만든다. 닉네임은 발송 시점에 읽은 값이며, 읽지 못하면 null이다. */
final class PushMessageComposer {

    static final String FEED_TITLE = "새 만화가 올라왔어요";
    static final String FEED_BODY = "새 피드를 확인해 보세요.";
    static final String COMMENT_TITLE = "새 댓글이 달렸어요";
    static final String LIKE_TITLE = "내 만화에 좋아요가 도착했어요";
    static final String FOLLOW_TITLE = "새 팔로워가 생겼어요";
    static final String DAILY_TOPIC_TITLE = "오늘의 추천 주제";
    static final String UNKNOWN_ACTOR = "누군가";

    private PushMessageComposer() {
    }

    static PushMessage compose(PushEventType type, UUID eventId, @Nullable UUID feedId, Content content,
                               @Nullable String nickname) {
        return switch (content) {
            case FeedPublishedContent ignored -> message(type, FEED_TITLE, FEED_BODY, eventId, feedId, Map.of());
            case CommentContent comment -> message(type, COMMENT_TITLE, commentBody(comment, nickname),
                    eventId, feedId, Map.of());
            case LikeDigestContent like -> message(type, LIKE_TITLE, likeBody(like, nickname), eventId, feedId,
                    Map.of("likeCount", Integer.toString(like.likeCount())));
            case FollowContent follow -> new PushMessage(FOLLOW_TITLE, follow.actorNickname() + "님이 팔로우했어요.",
                    eventId, new ProfileDestination(follow.actorUserId(), follow.expiresAt()), Map.of(
                            "type", type.name(), "eventId", eventId.toString(),
                            "actorUserId", follow.actorUserId().toString(),
                            "recipientUserId", follow.recipientUserId().toString()));
            case DailyTopicContent topic -> new PushMessage(DAILY_TOPIC_TITLE, topic.message(), eventId,
                    new DiaryWriteDestination(topic.expiresAt()), Map.of("type", type.name(),
                            "eventId", eventId.toString(), "topicDate", topic.date().toString()));
        };
    }

    static PushMessage feedPublished(UUID eventId, UUID feedId) {
        return compose(PushEventType.FEED_PUBLISHED, eventId, feedId, new FeedPublishedContent(), null);
    }

    private static String commentBody(CommentContent comment, @Nullable String nickname) {
        String place = comment.recipientIsFeedAuthor() ? "내 만화" : "참여한 만화";
        // '누군가님이'처럼 어색하지 않도록 닉네임이 없으면 존칭을 붙이지 않는다.
        String subject = usable(nickname) ? nickname + "님이" : UNKNOWN_ACTOR;
        return subject + " " + place + "에 댓글을 남겼어요.";
    }

    private static String likeBody(LikeDigestContent like, @Nullable String nickname) {
        if (!like.nicknameUsable() || !usable(nickname)) {
            // '누군가 외 N명'은 어색하므로 닉네임을 못 쓰면 전체 인원만 적는다.
            return like.likeCount() <= 1 ? UNKNOWN_ACTOR + " 좋아요를 눌렀어요." : like.likeCount() + "명이 좋아요를 눌렀어요.";
        }
        if (like.likeCount() <= 1) {
            return nickname + "님이 좋아요를 눌렀어요.";
        }
        return nickname + "님 외 " + (like.likeCount() - 1) + "명이 좋아요를 눌렀어요.";
    }

    private static boolean usable(@Nullable String nickname) {
        return nickname != null && !nickname.isBlank();
    }

    private static PushMessage message(PushEventType type, String title, String body, UUID eventId, UUID feedId,
                                       Map<String, String> extra) {
        Map<String, String> data = new HashMap<>(extra);
        data.put("type", type.name());
        data.put("eventId", eventId.toString());
        data.put("feedId", feedId.toString());
        return new PushMessage(title, body, eventId, new FeedDestination(feedId), data);
    }
}
