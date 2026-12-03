package com.harudle.push.service;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 좋아요 묶음 창 길이다. */
@ConfigurationProperties(prefix = "harudle.push")
public record ReactionPushProperties(LikeDigest likeDigest) {
    public ReactionPushProperties {
        if (likeDigest == null) {
            likeDigest = new LikeDigest(null);
        }
    }

    public static ReactionPushProperties defaults() {
        return new ReactionPushProperties(null);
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
}
