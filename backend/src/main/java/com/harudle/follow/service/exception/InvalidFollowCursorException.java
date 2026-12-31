package com.harudle.follow.service.exception;

public final class InvalidFollowCursorException extends RuntimeException {
    public InvalidFollowCursorException() {
        super("페이지 커서가 올바르지 않거나 조회 조건과 일치하지 않습니다.");
    }
}
