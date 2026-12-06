package com.harudle.push.infrastructure;

/**
 * 새 피드, 댓글, 좋아요 묶음 푸시가 같은 기준으로 유효 기기를 고르도록 공유하는 SQL 조각이다.
 * 등록 별칭은 {@code r}, 세션 별칭은 {@code s}로 쓴다.
 */
final class ValidPushRegistrationSql {

    /** 탈퇴하지 않은 회원과 종료되지 않은 세션을 연결한다. */
    static final String JOINS = """
            JOIN users push_user ON push_user.id = r.user_id AND push_user.deleted_at IS NULL
            JOIN auth_sessions s ON s.id = r.session_id AND s.user_id = r.user_id AND s.revoked_at IS NULL
            """;

    /** 해제되지 않은 등록이며, 만료되지 않은 Refresh Token이 있는 세션이다. */
    private static final String VALID_REGISTRATION = """
            r.revoked_at IS NULL
              AND EXISTS (
                  SELECT 1 FROM refresh_tokens rt
                  WHERE rt.session_id = s.id AND rt.user_id = s.user_id
                    AND rt.revoked_at IS NULL AND rt.expires_at > %s
              )
            """;

    static final String CONDITION = VALID_REGISTRATION.formatted("CURRENT_TIMESTAMP");
    static final String CONDITION_AT_PARAMETER = VALID_REGISTRATION.formatted("?");

    private ValidPushRegistrationSql() {
    }
}
