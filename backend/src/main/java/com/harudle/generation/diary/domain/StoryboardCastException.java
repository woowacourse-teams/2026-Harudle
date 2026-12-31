package com.harudle.generation.diary.domain;

import java.io.Serial;
import java.util.Objects;

/**
 * 스토리보드 응답의 등장인물 연결이 맞지 않는다.
 *
 * <p>다른 응답 형식 오류와 같은 {@link IllegalArgumentException}이므로 생성 실패 종류와 보조 제공자 재요청은
 * 그대로다. 운영자가 등록 캐릭터 기능 때문에 늘어난 실패를 구분할 수 있도록 고정된 {@link Reason}만 로그와
 * 지표에 남기고, 응답 원문은 남기지 않는다.
 */
public final class StoryboardCastException extends IllegalArgumentException {

    @Serial
    private static final long serialVersionUID = 1L;

    private final Reason reason;

    public StoryboardCastException(Reason reason, String message) {
        super(message);
        this.reason = Objects.requireNonNull(reason);
    }

    public Reason reason() {
        return reason;
    }

    public enum Reason {
        /** 등장인물 목록이 없거나 null 항목이 있다. */
        CAST_MISSING,
        /** 등장인물 수가 상한을 넘는다. */
        CAST_TOO_MANY,
        /** 같은 등장인물 ID가 두 번 나온다. */
        CAST_ID_DUPLICATED,
        /** 등록되지 않은 인물에 이름표가 없다. */
        UNREGISTERED_LABEL_MISSING,
        /** 후보에 없는 캐릭터 프로필을 참조한다. */
        PROFILE_REF_UNKNOWN,
        /** 같은 캐릭터 프로필을 두 등장인물에 연결한다. */
        PROFILE_REF_DUPLICATED,
        /** 패널의 등장인물 ID 형식이 틀리거나 한 패널에 중복된다. */
        PANEL_CAST_ID_INVALID,
        /** 패널이 등장인물 목록에 없는 ID를 쓴다. */
        PANEL_CAST_ID_UNKNOWN,
        /** 어느 패널에도 나오지 않는 등장인물이 있다. */
        CAST_NOT_IN_PANEL,
        /** 등장인물 목록 없이 패널이 등장인물 ID를 쓴다. */
        PANEL_CAST_WITHOUT_CAST
    }
}
