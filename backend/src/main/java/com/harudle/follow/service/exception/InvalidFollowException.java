package com.harudle.follow.service.exception;

public final class InvalidFollowException extends RuntimeException {
    public InvalidFollowException() {
        super("팔로우 대상이 올바르지 않습니다.");
    }
}
