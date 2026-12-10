package com.harudle.event.santavillage.presentation;

import com.harudle.common.error.ErrorType;
import com.harudle.common.error.ProblemDetailFactory;
import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageDailyLetterLimitException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import com.harudle.event.santavillage.domain.exception.SantaVillagePhotoInvalidException;
import com.harudle.event.santavillage.domain.exception.SantaVillageSceneryFullException;
import com.harudle.event.santavillage.service.exception.SantaVillageAlreadyExistsException;
import com.harudle.event.santavillage.service.exception.SantaVillageBlockedException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicAlreadySentException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicNotReadyException;
import com.harudle.event.santavillage.service.exception.SantaVillageLetterNotFoundException;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import com.harudle.event.santavillage.service.exception.SantaVillagePhotoUnavailableException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 산타마을 API의 이벤트 예외를 처리한다. 다른 예외는 공용 처리기로 넘어간다. */
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = {SantaVillageController.class, PublicSantaVillageController.class})
class SantaVillageExceptionHandler {

    private final ProblemDetailFactory problems;

    SantaVillageExceptionHandler(ProblemDetailFactory problems) {
        this.problems = problems;
    }

    @ExceptionHandler(SantaVillageNotFoundException.class)
    ResponseEntity<ProblemDetail> notFound(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_NOT_FOUND, request);
    }

    @ExceptionHandler(SantaVillageAlreadyExistsException.class)
    ResponseEntity<ProblemDetail> alreadyExists(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_ALREADY_EXISTS, request);
    }

    @ExceptionHandler(SantaVillageLetterNotFoundException.class)
    ResponseEntity<ProblemDetail> letterNotFound(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_LETTER_NOT_FOUND, request);
    }

    @ExceptionHandler(SantaVillageOwnVillageException.class)
    ResponseEntity<ProblemDetail> ownVillage(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_OWN_VILLAGE, request);
    }

    @ExceptionHandler(SantaVillageBlockedException.class)
    ResponseEntity<ProblemDetail> blocked(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_BLOCKED, request);
    }

    @ExceptionHandler(SantaVillageComicNotReadyException.class)
    ResponseEntity<ProblemDetail> comicNotReady(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_COMIC_NOT_READY, request);
    }

    @ExceptionHandler(SantaVillageComicAlreadySentException.class)
    ResponseEntity<ProblemDetail> comicAlreadySent(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_COMIC_ALREADY_SENT, request);
    }

    @ExceptionHandler(SantaVillageClosedException.class)
    ResponseEntity<ProblemDetail> closed(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_CLOSED, request);
    }

    @ExceptionHandler(SantaVillageFullException.class)
    ResponseEntity<ProblemDetail> full(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_FULL, request);
    }

    @ExceptionHandler(SantaVillageDailyLetterLimitException.class)
    ResponseEntity<ProblemDetail> dailyLetterLimit(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_DAILY_LETTER_LIMIT, request);
    }

    // 요청 본문의 개수 검사와 같은 실패라서 새 코드 없이 공용 검증 오류로 돌려준다.
    @ExceptionHandler(SantaVillageSceneryFullException.class)
    ResponseEntity<ProblemDetail> sceneryFull(HttpServletRequest request) {
        return ResponseEntity.status(ErrorType.VALIDATION_ERROR.status())
                .body(problems.create(ErrorType.VALIDATION_ERROR, request));
    }

    @ExceptionHandler(SantaVillagePhotoInvalidException.class)
    ResponseEntity<ProblemDetail> photoInvalid(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_PHOTO_INVALID, request);
    }

    @ExceptionHandler(SantaVillagePhotoUnavailableException.class)
    ResponseEntity<ProblemDetail> photoUnavailable(HttpServletRequest request) {
        return respond(SantaVillageError.SANTA_VILLAGE_PHOTO_UNAVAILABLE, request);
    }

    private ResponseEntity<ProblemDetail> respond(SantaVillageError error, HttpServletRequest request) {
        return ResponseEntity.status(error.status()).body(error.toProblem(problems, request));
    }
}
