package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.CommentContent;
import com.harudle.push.infrastructure.JdbcPushDeliveryQueue.LikeDigestContent;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PushMessageComposerTest {

    private static final UUID EVENT = UUID.randomUUID();
    private static final UUID FEED = UUID.randomUUID();

    @Test
    @DisplayName("새 피드 문구와 data는 기존 값 그대로다")
    void keepsFeedPublishedMessage() {
        PushMessage message = PushMessageComposer.feedPublished(EVENT, FEED);

        assertThat(message.title()).isEqualTo("새 만화가 올라왔어요");
        assertThat(message.body()).isEqualTo("새 피드를 확인해 보세요.");
        assertThat(message.data()).isEqualTo(Map.of("type", "FEED_PUBLISHED", "eventId", EVENT.toString(),
                "feedId", FEED.toString()));
    }

    @Test
    @DisplayName("댓글은 수신자 역할에 따라 본문이 다르고 닉네임을 못 읽으면 누군가로 쓴다")
    void composesCommentByRecipientRole() {
        UUID actor = UUID.randomUUID();

        assertThat(comment(new CommentContent(actor, true), "디디").body())
                .isEqualTo("디디님이 내 만화에 댓글을 남겼어요.");
        assertThat(comment(new CommentContent(actor, false), "디디").body())
                .isEqualTo("디디님이 참여한 만화에 댓글을 남겼어요.");
        assertThat(comment(new CommentContent(actor, false), null).body())
                .isEqualTo("누군가 참여한 만화에 댓글을 남겼어요.");
        PushMessage message = comment(new CommentContent(actor, true), " ");
        assertThat(message.title()).isEqualTo("새 댓글이 달렸어요");
        assertThat(message.body()).isEqualTo("누군가 내 만화에 댓글을 남겼어요.");
        assertThat(message.data()).isEqualTo(Map.of("type", "COMMENT_CREATED", "eventId", EVENT.toString(),
                "feedId", FEED.toString()));
    }

    @Test
    @DisplayName("좋아요 묶음은 고정 개수로 본문을 만들고 닉네임을 못 쓰면 한 명은 누군가로, 여러 명은 인원만 쓴다")
    void composesLikeDigestWithFixedCount() {
        UUID actor = UUID.randomUUID();

        assertThat(like(new LikeDigestContent(1, actor, true), "비").body()).isEqualTo("비님이 좋아요를 눌렀어요.");
        PushMessage many = like(new LikeDigestContent(3, actor, true), "하루");
        assertThat(many.title()).isEqualTo("내 만화에 좋아요가 도착했어요");
        assertThat(many.body()).isEqualTo("하루님 외 2명이 좋아요를 눌렀어요.");
        assertThat(many.data()).containsEntry("type", "LIKE_DIGEST").containsEntry("likeCount", "3");
        PushMessage blocked = like(new LikeDigestContent(2, actor, false), "하루");
        assertThat(blocked.body()).isEqualTo("2명이 좋아요를 눌렀어요.");
        assertThat(blocked.data()).containsEntry("likeCount", "2");
        assertThat(like(new LikeDigestContent(3, null, false), null).body()).isEqualTo("3명이 좋아요를 눌렀어요.");
        assertThat(like(new LikeDigestContent(3, actor, true), null).body()).isEqualTo("3명이 좋아요를 눌렀어요.");
        assertThat(like(new LikeDigestContent(1, actor, false), "하루").body()).isEqualTo("누군가 좋아요를 눌렀어요.");
    }

    private static PushMessage comment(CommentContent content, String nickname) {
        return PushMessageComposer.compose(PushEventType.COMMENT_CREATED, EVENT, FEED, content, nickname);
    }

    private static PushMessage like(LikeDigestContent content, String nickname) {
        return PushMessageComposer.compose(PushEventType.LIKE_DIGEST, EVENT, FEED, content, nickname);
    }
}
