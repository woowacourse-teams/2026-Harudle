package com.harudle.push.service;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 좋아요 묶음 창 길이와 댓글 참여자 수신 상한이다. */
@ConfigurationProperties(prefix = "harudle.push")
public record ReactionPushProperties(LikeDigest likeDigest, Comment comment) {
    public ReactionPushProperties {
        if (likeDigest == null) {
            likeDigest = new LikeDigest(null);
        }
        if (comment == null) {
            comment = new Comment(null);
        }
    }

    public static ReactionPushProperties defaults() {
        return new ReactionPushProperties(null, null);
    }

    public record LikeDigest(Duration window) {
        public LikeDigest {
            if (window == null) {
                window = Duration.ofMinutes(10);
            }
            if (window.isZero() || window.isNegative()) {
                throw new IllegalArgumentException("좋아요 묶음 창 길이는 0보다 커야 합니다.");
            }
        }
    }

    public record Comment(Integer maxParticipants) {
        public Comment {
            if (maxParticipants == null) {
                maxParticipants = 50;
            }
            if (maxParticipants < 1) {
                throw new IllegalArgumentException("댓글 참여자 수신 상한은 1 이상이어야 합니다.");
            }
        }
    }
}
