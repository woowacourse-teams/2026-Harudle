package com.harudle.event.santavillage.presentation;

import com.harudle.common.error.ProblemDetailFactory;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/** 산타마을 에러 코드. 이벤트를 지울 때 공용 ErrorType을 고치지 않도록 이벤트 안에 둔다. */
enum SantaVillageError {
    SANTA_VILLAGE_NOT_FOUND(
            HttpStatus.NOT_FOUND,
            "Santa village not found",
            "산타마을을 찾을 수 없습니다."
    ),
    SANTA_VILLAGE_ALREADY_EXISTS(
            HttpStatus.CONFLICT,
            "Santa village already exists",
            "이미 만든 산타마을이 있습니다."
    ),
    SANTA_VILLAGE_LETTER_NOT_FOUND(
            HttpStatus.BAD_REQUEST,
            "Santa village letter not found",
            "이 산타마을에 온 편지가 아닙니다."
    ),
    SANTA_VILLAGE_OWN_VILLAGE(
            HttpStatus.FORBIDDEN,
            "Own santa village",
            "내 산타마을에는 편지를 보낼 수 없습니다."
    ),
    SANTA_VILLAGE_BLOCKED(
            HttpStatus.FORBIDDEN,
            "Santa village blocked",
            "이 산타마을에는 편지를 보낼 수 없습니다."
    ),
    SANTA_VILLAGE_COMIC_NOT_READY(
            HttpStatus.CONFLICT,
            "Santa village comic not ready",
            "보낼 수 있는 네컷만화가 아닙니다. 만화가 완성된 뒤 다시 보내 주세요."
    ),
    SANTA_VILLAGE_COMIC_ALREADY_SENT(
            HttpStatus.CONFLICT,
            "Santa village comic already sent",
            "이 네컷만화는 이미 다른 산타마을에 보냈습니다."
    ),
    SANTA_VILLAGE_CLOSED(
            HttpStatus.CONFLICT,
            "Santa village closed",
            "산타마을 편지 마감 시각이 지났습니다."
    ),
    SANTA_VILLAGE_FULL(
            HttpStatus.CONFLICT,
            "Santa village full",
            "산타마을에 편지가 가득 찼습니다."
    ),
    SANTA_VILLAGE_DAILY_LETTER_LIMIT(
            HttpStatus.CONFLICT,
            "Santa village daily letter limit",
            "같은 마을에는 하루에 한 통만 보낼 수 있어요. 내일 다시 보내 주세요."
    ),
    SANTA_VILLAGE_PHOTO_INVALID(
            HttpStatus.BAD_REQUEST,
            "Santa village photo invalid",
            "8MB 이하의 JPEG 사진만 올릴 수 있습니다."
    ),
    SANTA_VILLAGE_PHOTO_UNAVAILABLE(
            HttpStatus.SERVICE_UNAVAILABLE,
            "Santa village photo unavailable",
            "지금은 사진을 저장할 수 없습니다. 잠시 뒤 다시 시도해 주세요."
    );

    private final HttpStatus status;
    private final String title;
    private final String detail;

    SantaVillageError(HttpStatus status, String title, String detail) {
        this.status = status;
        this.title = title;
        this.detail = detail;
    }

    HttpStatus status() {
        return status;
    }

    ProblemDetail toProblem(ProblemDetailFactory problems, HttpServletRequest request) {
        return problems.create(status, name(), title, detail, request);
    }
}
