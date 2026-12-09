package com.harudle.event.santavillage.presentation;

import com.harudle.common.error.ErrorType;
import com.harudle.common.error.ProblemDetailFactory;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.CacheControl;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 없는 마을의 404가 공유 수집기나 CDN에 남지 않게 한다. */
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = SantaVillagePreviewController.class)
class SantaVillagePreviewExceptionHandler {

    private final ProblemDetailFactory problems;

    SantaVillagePreviewExceptionHandler(ProblemDetailFactory problems) {
        this.problems = problems;
    }

    @ExceptionHandler(SantaVillageNotFoundException.class)
    ResponseEntity<ProblemDetail> notFound(HttpServletRequest request) {
        ErrorType error = ErrorType.SANTA_VILLAGE_NOT_FOUND;
        return ResponseEntity.status(error.status()).cacheControl(CacheControl.noStore())
                .body(problems.create(error, request));
    }
}
