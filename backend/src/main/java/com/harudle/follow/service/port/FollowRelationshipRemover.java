package com.harudle.follow.service.port;

import java.util.UUID;

/** 사용자 쌍을 잠근 차단 트랜잭션에서 두 방향의 팔로우를 함께 지운다. */
public interface FollowRelationshipRemover {
    void removeBetween(UUID first, UUID second);
}
