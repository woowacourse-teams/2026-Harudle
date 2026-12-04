CREATE TABLE user_follows (
    follower_id UUID NOT NULL,
    following_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT pk_user_follows PRIMARY KEY (follower_id, following_id),
    CONSTRAINT ck_user_follows_not_self CHECK (follower_id <> following_id),
    CONSTRAINT fk_user_follows_follower FOREIGN KEY (follower_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_follows_following FOREIGN KEY (following_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_user_follows_following_timeline ON user_follows (follower_id, created_at DESC, following_id DESC);
CREATE INDEX idx_user_follows_follower_timeline ON user_follows (following_id, created_at DESC, follower_id DESC);
