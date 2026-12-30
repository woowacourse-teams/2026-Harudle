package com.harudle.follow.query;

import java.time.Instant;
import java.util.UUID;

public record FollowCursor(Instant createdAt, UUID relatedUserId) {
}
