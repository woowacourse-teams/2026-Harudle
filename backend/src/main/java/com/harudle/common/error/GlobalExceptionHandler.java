package com.harudle.common.error;

import com.harudle.admin.service.exception.AdminGenerationHistoryDateRangeException;
import com.harudle.admin.service.exception.AdminGenerationLimitBelowUsageException;
import com.harudle.admin.service.exception.AdminGenerationUsageConflictException;
import com.harudle.admin.service.exception.AdminInactiveUserException;
import com.harudle.admin.service.exception.AdminReportNotFoundException;
import com.harudle.admin.service.exception.AdminReportReviewConflictException;
import com.harudle.admin.service.exception.AdminUserNotFoundException;
import com.harudle.admin.service.exception.InvalidAdminReportReviewException;
import com.harudle.auth.application.AccountSuspendedException;
import com.harudle.auth.application.ProfileImageCapacityExceededException;
import com.harudle.auth.application.ProfileImageStorageException;
import com.harudle.auth.domain.exception.InvalidNicknameException;
import com.harudle.auth.domain.exception.NicknameAlreadyInUseException;
import com.harudle.auth.domain.exception.PublicProfileNotAssignedException;
import com.harudle.auth.presentation.AuthenticationRequiredException;
import com.harudle.block.domain.InvalidBlockException;
import com.harudle.block.service.exception.BlockTargetNotFoundException;
import com.harudle.block.service.exception.BlockUnavailableException;
import com.harudle.block.service.exception.InvalidBlockCursorException;
import com.harudle.category.domain.exception.InvalidCategoryException;
import com.harudle.character.domain.exception.InvalidCharacterException;
import com.harudle.character.service.exception.CharacterLimitExceededException;
import com.harudle.character.service.exception.CharacterNameAlreadyUsedException;
import com.harudle.character.service.exception.CharacterNotFoundException;
import com.harudle.character.service.exception.CharacterProtagonistAlreadyExistsException;
import com.harudle.character.service.exception.CharacterVersionConflictException;
import com.harudle.category.service.exception.CategoryInactiveException;
import com.harudle.category.service.exception.CategoryNameAlreadyUsedException;
import com.harudle.category.service.exception.CategoryNotFoundException;
import com.harudle.comment.service.exception.CommentAccessDeniedException;
import com.harudle.comment.service.exception.CommentIntegrationUnavailableException;
import com.harudle.comment.service.exception.CommentNotFoundException;
import com.harudle.comment.service.exception.InvalidCommentCursorException;
import com.harudle.common.validation.InvalidIdempotencyKeyException;
import com.harudle.diary.infrastructure.crypto.DiarySourceTextCryptoException;
import com.harudle.diary.service.exception.DiaryAccessDeniedException;
import com.harudle.diary.service.exception.DiaryNotFoundException;
import com.harudle.diary.service.exception.DiaryNotPublishableException;
import com.harudle.diary.service.exception.DiarySourceTextWriteException;
import com.harudle.event.santavillage.domain.exception.SantaVillageClosedException;
import com.harudle.event.santavillage.domain.exception.SantaVillageFullException;
import com.harudle.event.santavillage.domain.exception.SantaVillageOwnVillageException;
import com.harudle.event.santavillage.service.exception.SantaVillageAlreadyExistsException;
import com.harudle.event.santavillage.service.exception.SantaVillageBlockedException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicAlreadySentException;
import com.harudle.event.santavillage.service.exception.SantaVillageComicNotReadyException;
import com.harudle.event.santavillage.service.exception.SantaVillageLetterNotFoundException;
import com.harudle.event.santavillage.service.exception.SantaVillageNotFoundException;
import com.harudle.feed.service.exception.ContentRestrictedException;
import com.harudle.feed.service.exception.DiaryAlreadyPublishedException;
import com.harudle.feed.service.exception.FeedAccessDeniedException;
import com.harudle.feed.service.exception.FeedIntegrationUnavailableException;
import com.harudle.feed.service.exception.FeedNotFoundException;
import com.harudle.feed.service.exception.InvalidFeedCursorException;
import com.harudle.follow.service.exception.FollowTargetNotFoundException;
import com.harudle.follow.service.exception.InvalidFollowCursorException;
import com.harudle.follow.service.exception.InvalidFollowException;
import com.harudle.generation.diary.service.exception.AiGenerationException;
import com.harudle.generation.diary.service.exception.DiaryGenerationFailedException;
import com.harudle.generation.diary.service.exception.DiaryGenerationNotFoundException;
import com.harudle.generation.diary.service.exception.GenerationCapacityExceededException;
import com.harudle.generation.diary.service.exception.GenerationInProgressException;
import com.harudle.generation.diary.service.exception.GenerationUnavailableException;
import com.harudle.generation.diary.service.exception.IdempotencyKeyConflictException;
import com.harudle.generation.diary.service.port.ImageStorageException;
import com.harudle.generation.usage.service.exception.DailyGenerationLimitExceededException;
import com.harudle.guest.application.exception.GuestSessionExpiredException;
import com.harudle.guest.application.exception.GuestSessionRequiredException;
import com.harudle.guest.application.exception.GuestDiaryAlreadyClaimedException;
import com.harudle.guest.application.exception.GuestDiaryClaimForbiddenException;
import com.harudle.guest.application.exception.GuestDiaryClaimLimitExceededException;
import com.harudle.guest.application.exception.GuestDiaryClaimNotFoundException;
import com.harudle.guest.application.exception.GuestTrialAlreadyUsedException;
import com.harudle.legal.application.InvalidTermsAcceptanceException;
import com.harudle.legal.application.LegalDocumentChangedException;
import com.harudle.legal.application.LegalDocumentNotFoundException;
import com.harudle.legal.application.TermsAcceptanceRequiredException;
import com.harudle.moderation.domain.InvalidModerationChangeException;
import com.harudle.moderation.service.ModerationAccessDeniedException;
import com.harudle.moderation.service.ModerationConflictException;
import com.harudle.moderation.service.ModerationTargetNotFoundException;
import com.harudle.notification.service.exception.InvalidNotificationCursorException;
import com.harudle.notification.service.exception.NotificationAccessDeniedException;
import com.harudle.notification.service.exception.NotificationIntegrationUnavailableException;
import com.harudle.notification.service.exception.NotificationNotFoundException;
import com.harudle.report.domain.InvalidReportException;
import com.harudle.report.service.exception.ReportTargetNotFoundException;
import com.harudle.search.service.exception.SearchUnavailableException;
import com.harudle.share.service.exception.ShareGenerationFailedException;
import com.harudle.share.service.exception.ShareNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.util.DisconnectedClientHelper;

@RestControllerAdvice
@NullMarked
class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private final ProblemDetailFactory problemDetailFactory;
    private final ApiExceptionLogger apiExceptionLogger;

    GlobalExceptionHandler(
            ProblemDetailFactory problemDetailFactory,
            ApiExceptionLogger apiExceptionLogger
    ) {
        this.problemDetailFactory = problemDetailFactory;
        this.apiExceptionLogger = apiExceptionLogger;
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        ProblemDetail problemDetail = problemDetailFactory.create(
                ErrorType.VALIDATION_ERROR,
                extractRequest(request),
                FieldValidationErrorMapper.from(exception.getBindingResult())
        );
        return new ResponseEntity<>(problemDetail, headers, status);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        return createValidationResponse(headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleMissingServletRequestParameter(
            MissingServletRequestParameterException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        return createValidationResponse(headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleTypeMismatch(
            TypeMismatchException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        return createValidationResponse(headers, status, request);
    }

    @Override
    protected @Nullable ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        if (exception.isForReturnValue()) {
            return super.handleHandlerMethodValidationException(exception, headers, status, request);
        }
        return createValidationResponse(headers, status, request);
    }

    @ExceptionHandler(LegalDocumentNotFoundException.class)
    ResponseEntity<ProblemDetail> handleLegalDocumentNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.LEGAL_DOCUMENT_NOT_FOUND, request);
    }

    @ExceptionHandler(LegalDocumentChangedException.class)
    ResponseEntity<ProblemDetail> handleLegalDocumentChanged(HttpServletRequest request) {
        return createResponse(ErrorType.LEGAL_DOCUMENT_CHANGED, request);
    }

    @ExceptionHandler(InvalidTermsAcceptanceException.class)
    ResponseEntity<ProblemDetail> handleInvalidTermsAcceptance(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_TERMS_ACCEPTANCE, request);
    }

    @ExceptionHandler(TermsAcceptanceRequiredException.class)
    ResponseEntity<ProblemDetail> handleTermsAcceptanceRequired(HttpServletRequest request) {
        return createResponse(ErrorType.TERMS_ACCEPTANCE_REQUIRED, request);
    }

    @ExceptionHandler(AccountSuspendedException.class)
    ResponseEntity<ProblemDetail> handleAccountSuspendedException(HttpServletRequest request) {
        return createResponse(ErrorType.ACCOUNT_SUSPENDED, request);
    }

    @ExceptionHandler(AdminReportNotFoundException.class)
    ResponseEntity<ProblemDetail> handleAdminReportNotFoundException(HttpServletRequest request) {
        return createResponse(ErrorType.ADMIN_REPORT_NOT_FOUND, request);
    }

    @ExceptionHandler(AdminReportReviewConflictException.class)
    ResponseEntity<ProblemDetail> handleAdminReportReviewConflictException(HttpServletRequest request) {
        return createResponse(ErrorType.ADMIN_REPORT_REVIEW_CONFLICT, request);
    }

    @ExceptionHandler(InvalidAdminReportReviewException.class)
    ResponseEntity<ProblemDetail> handleInvalidAdminReportReviewException(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_ADMIN_REPORT_REVIEW, request);
    }

    @ExceptionHandler(ModerationTargetNotFoundException.class)
    ResponseEntity<ProblemDetail> handleModerationTargetNotFoundException(HttpServletRequest request) {
        return createResponse(ErrorType.MODERATION_TARGET_NOT_FOUND, request);
    }

    @ExceptionHandler(ModerationConflictException.class)
    ResponseEntity<ProblemDetail> handleModerationConflictException(HttpServletRequest request) {
        return createResponse(ErrorType.MODERATION_CONFLICT, request);
    }

    @ExceptionHandler(InvalidModerationChangeException.class)
    ResponseEntity<ProblemDetail> handleInvalidModerationChangeException(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_MODERATION_CHANGE, request);
    }

    @ExceptionHandler(ModerationAccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleModerationAccessDeniedException(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(ContentRestrictedException.class)
    ResponseEntity<ProblemDetail> handleContentRestricted(HttpServletRequest request) {
        return createResponse(ErrorType.CONTENT_RESTRICTED, request);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ProblemDetail> handleValidation(HttpServletRequest request) {
        return createResponse(ErrorType.VALIDATION_ERROR, request);
    }

    @ExceptionHandler(InvalidNicknameException.class)
    ResponseEntity<ProblemDetail> handleInvalidNickname(
            InvalidNicknameException exception,
            HttpServletRequest request
    ) {
        return createResponse(
                ErrorType.VALIDATION_ERROR,
                request,
                List.of(new FieldValidationError("nickname", exception.getMessage()))
        );
    }

    @ExceptionHandler(NicknameAlreadyInUseException.class)
    ResponseEntity<ProblemDetail> handleNicknameAlreadyInUse(HttpServletRequest request) {
        return createResponse(ErrorType.NICKNAME_ALREADY_IN_USE, request);
    }

    @ExceptionHandler(PublicProfileNotAssignedException.class)
    ResponseEntity<ProblemDetail> handlePublicProfileNotAssigned(HttpServletRequest request) {
        return createResponse(ErrorType.PUBLIC_PROFILE_NOT_ASSIGNED, request);
    }

    @ExceptionHandler(InvalidIdempotencyKeyException.class)
    ResponseEntity<ProblemDetail> handleInvalidIdempotencyKey(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_IDEMPOTENCY_KEY, request);
    }

    @ExceptionHandler(AuthenticationRequiredException.class)
    ResponseEntity<ProblemDetail> handleAuthenticationRequired(HttpServletRequest request) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
        return ResponseEntity
                .status(ErrorType.UNAUTHORIZED.status())
                .headers(headers)
                .body(problemDetailFactory.create(ErrorType.UNAUTHORIZED, request));
    }

    @ExceptionHandler(GuestSessionRequiredException.class)
    ResponseEntity<ProblemDetail> handleGuestSessionRequired(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_SESSION_REQUIRED, request);
    }

    @ExceptionHandler(GuestSessionExpiredException.class)
    ResponseEntity<ProblemDetail> handleGuestSessionExpired(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_SESSION_EXPIRED, request);
    }

    @ExceptionHandler(DiaryAccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleDiaryAccessDenied(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(DiaryNotFoundException.class)
    ResponseEntity<ProblemDetail> handleDiaryNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.DIARY_NOT_FOUND, request);
    }

    @ExceptionHandler(DiaryGenerationNotFoundException.class)
    ResponseEntity<ProblemDetail> handleGenerationNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_NOT_FOUND, request);
    }

    @ExceptionHandler(CategoryNotFoundException.class)
    ResponseEntity<ProblemDetail> handleCategoryNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.CATEGORY_NOT_FOUND, request);
    }

    @ExceptionHandler(CategoryInactiveException.class)
    ResponseEntity<ProblemDetail> handleCategoryInactive(HttpServletRequest request) {
        return createResponse(ErrorType.CATEGORY_INACTIVE, request);
    }

    @ExceptionHandler(CategoryNameAlreadyUsedException.class)
    ResponseEntity<ProblemDetail> handleCategoryNameAlreadyUsed(HttpServletRequest request) {
        return createResponse(ErrorType.CATEGORY_NAME_ALREADY_USED, request);
    }

    @ExceptionHandler(InvalidCategoryException.class)
    ResponseEntity<ProblemDetail> handleInvalidCategory(InvalidCategoryException exception, HttpServletRequest request) {
        return createResponse(
                ErrorType.VALIDATION_ERROR,
                request,
                List.of(new FieldValidationError(exception.getField(), exception.getMessage()))
        );
    }

    @ExceptionHandler(CharacterNotFoundException.class)
    ResponseEntity<ProblemDetail> handleCharacterNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.CHARACTER_NOT_FOUND, request);
    }

    @ExceptionHandler(CharacterLimitExceededException.class)
    ResponseEntity<ProblemDetail> handleCharacterLimitExceeded(HttpServletRequest request) {
        return createResponse(ErrorType.CHARACTER_LIMIT_EXCEEDED, request);
    }

    @ExceptionHandler(CharacterNameAlreadyUsedException.class)
    ResponseEntity<ProblemDetail> handleCharacterNameAlreadyUsed(HttpServletRequest request) {
        return createResponse(ErrorType.CHARACTER_NAME_ALREADY_USED, request);
    }

    @ExceptionHandler(CharacterProtagonistAlreadyExistsException.class)
    ResponseEntity<ProblemDetail> handleCharacterProtagonistAlreadyExists(HttpServletRequest request) {
        return createResponse(ErrorType.CHARACTER_PROTAGONIST_ALREADY_EXISTS, request);
    }

    @ExceptionHandler(CharacterVersionConflictException.class)
    ResponseEntity<ProblemDetail> handleCharacterVersionConflict(HttpServletRequest request) {
        return createResponse(ErrorType.CHARACTER_VERSION_CONFLICT, request);
    }

    @ExceptionHandler(InvalidCharacterException.class)
    ResponseEntity<ProblemDetail> handleInvalidCharacter(InvalidCharacterException exception, HttpServletRequest request) {
        return createResponse(
                ErrorType.VALIDATION_ERROR,
                request,
                List.of(new FieldValidationError(exception.getField(), exception.getMessage()))
        );
    }

    @ExceptionHandler(ShareNotFoundException.class)
    ResponseEntity<ProblemDetail> handleShareNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.SHARE_NOT_FOUND, request);
    }

    @ExceptionHandler(FeedNotFoundException.class)
    ResponseEntity<ProblemDetail> handleFeedNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.FEED_NOT_FOUND, request);
    }

    @ExceptionHandler(InvalidReportException.class)
    ResponseEntity<ProblemDetail> handleInvalidReport(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_REPORT, request);
    }

    @ExceptionHandler(ReportTargetNotFoundException.class)
    ResponseEntity<ProblemDetail> handleReportTargetNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.REPORT_TARGET_NOT_FOUND, request);
    }

    @ExceptionHandler(InvalidBlockException.class)
    ResponseEntity<ProblemDetail> handleInvalidBlock(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_BLOCK, request);
    }

    @ExceptionHandler(BlockTargetNotFoundException.class)
    ResponseEntity<ProblemDetail> handleBlockTargetNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.BLOCK_TARGET_NOT_FOUND, request);
    }

    @ExceptionHandler(BlockUnavailableException.class)
    ResponseEntity<ProblemDetail> handleBlockUnavailable(HttpServletRequest request) {
        return createResponse(ErrorType.BLOCK_UNAVAILABLE, request);
    }

    @ExceptionHandler(InvalidBlockCursorException.class)
    ResponseEntity<ProblemDetail> handleInvalidBlockCursor(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_CURSOR, request);
    }

    @ExceptionHandler(InvalidFollowException.class)
    ResponseEntity<ProblemDetail> handleInvalidFollow(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_FOLLOW, request);
    }

    @ExceptionHandler(FollowTargetNotFoundException.class)
    ResponseEntity<ProblemDetail> handleFollowTargetNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.FOLLOW_TARGET_NOT_FOUND, request);
    }

    @ExceptionHandler(InvalidFollowCursorException.class)
    ResponseEntity<ProblemDetail> handleInvalidFollowCursor(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_CURSOR, request);
    }

    @ExceptionHandler(SantaVillageNotFoundException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_NOT_FOUND, request);
    }

    @ExceptionHandler(SantaVillageAlreadyExistsException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageAlreadyExists(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_ALREADY_EXISTS, request);
    }

    @ExceptionHandler(SantaVillageLetterNotFoundException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageLetterNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_LETTER_NOT_FOUND, request);
    }

    @ExceptionHandler(SantaVillageOwnVillageException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageOwnVillage(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_OWN_VILLAGE, request);
    }

    @ExceptionHandler(SantaVillageBlockedException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageBlocked(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_BLOCKED, request);
    }

    @ExceptionHandler(SantaVillageComicNotReadyException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageComicNotReady(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_COMIC_NOT_READY, request);
    }

    @ExceptionHandler(SantaVillageComicAlreadySentException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageComicAlreadySent(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_COMIC_ALREADY_SENT, request);
    }

    @ExceptionHandler(SantaVillageClosedException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageClosed(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_CLOSED, request);
    }

    @ExceptionHandler(SantaVillageFullException.class)
    ResponseEntity<ProblemDetail> handleSantaVillageFull(HttpServletRequest request) {
        return createResponse(ErrorType.SANTA_VILLAGE_FULL, request);
    }

    @ExceptionHandler(CommentNotFoundException.class)
    ResponseEntity<ProblemDetail> handleCommentNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.COMMENT_NOT_FOUND, request);
    }

    @ExceptionHandler(CommentAccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleCommentAccessDenied(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(InvalidCommentCursorException.class)
    ResponseEntity<ProblemDetail> handleInvalidCommentCursor(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_CURSOR, request);
    }

    @ExceptionHandler(CommentIntegrationUnavailableException.class)
    ResponseEntity<ProblemDetail> handleCommentUnavailable(
            CommentIntegrationUnavailableException exception,
            HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.COMMENT_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.COMMENT_UNAVAILABLE, request);
    }

    @ExceptionHandler(NotificationNotFoundException.class)
    ResponseEntity<ProblemDetail> handleNotificationNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.NOTIFICATION_NOT_FOUND, request);
    }

    @ExceptionHandler(NotificationAccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleNotificationAccessDenied(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(InvalidNotificationCursorException.class)
    ResponseEntity<ProblemDetail> handleInvalidNotificationCursor(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_CURSOR, request);
    }

    @ExceptionHandler(NotificationIntegrationUnavailableException.class)
    ResponseEntity<ProblemDetail> handleNotificationUnavailable(
            NotificationIntegrationUnavailableException exception,
            HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.NOTIFICATION_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.NOTIFICATION_UNAVAILABLE, request);
    }

    @ExceptionHandler(FeedAccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleFeedAccessDenied(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(InvalidFeedCursorException.class)
    ResponseEntity<ProblemDetail> handleInvalidFeedCursor(HttpServletRequest request) {
        return createResponse(ErrorType.INVALID_CURSOR, request);
    }

    @ExceptionHandler(DiaryNotPublishableException.class)
    ResponseEntity<ProblemDetail> handleDiaryNotPublishable(HttpServletRequest request) {
        return createResponse(ErrorType.DIARY_NOT_PUBLISHABLE, request);
    }

    @ExceptionHandler(DiaryAlreadyPublishedException.class)
    ResponseEntity<ProblemDetail> handleDiaryAlreadyPublished(HttpServletRequest request) {
        return createResponse(ErrorType.DIARY_ALREADY_PUBLISHED, request);
    }

    @ExceptionHandler(SearchUnavailableException.class)
    ResponseEntity<ProblemDetail> handleSearchUnavailable(HttpServletRequest request) {
        return createResponse(ErrorType.SEARCH_UNAVAILABLE, request);
    }

    @ExceptionHandler(FeedIntegrationUnavailableException.class)
    ResponseEntity<ProblemDetail> handleFeedUnavailable(
            FeedIntegrationUnavailableException exception,
            HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.FEED_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.FEED_UNAVAILABLE, request);
    }

    @ExceptionHandler(AdminUserNotFoundException.class)
    ResponseEntity<ProblemDetail> handleAdminUserNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.USER_NOT_FOUND, request);
    }

    @ExceptionHandler(AdminInactiveUserException.class)
    ResponseEntity<ProblemDetail> handleAdminInactiveUser(HttpServletRequest request) {
        return createResponse(ErrorType.INACTIVE_USER, request);
    }

    @ExceptionHandler(AdminGenerationUsageConflictException.class)
    ResponseEntity<ProblemDetail> handleAdminGenerationUsageConflict(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_USAGE_CONFLICT, request);
    }

    @ExceptionHandler(AdminGenerationLimitBelowUsageException.class)
    ResponseEntity<ProblemDetail> handleAdminGenerationLimitBelowUsage(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_LIMIT_BELOW_USAGE, request);
    }

    @ExceptionHandler(AdminGenerationHistoryDateRangeException.class)
    ResponseEntity<ProblemDetail> handleAdminGenerationHistoryDateRange(HttpServletRequest request) {
        return createResponse(ErrorType.VALIDATION_ERROR, request);
    }

    @ExceptionHandler(GenerationInProgressException.class)
    ResponseEntity<ProblemDetail> handleGenerationInProgress(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_IN_PROGRESS, request);
    }

    @ExceptionHandler(ShareGenerationFailedException.class)
    ResponseEntity<ProblemDetail> handleShareGenerationFailed(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_FAILED, request);
    }

    @ExceptionHandler(IdempotencyKeyConflictException.class)
    ResponseEntity<ProblemDetail> handleIdempotencyKeyConflict(HttpServletRequest request) {
        return createResponse(ErrorType.IDEMPOTENCY_KEY_CONFLICT, request);
    }

    @ExceptionHandler(GuestTrialAlreadyUsedException.class)
    ResponseEntity<ProblemDetail> handleGuestTrialAlreadyUsed(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_TRIAL_ALREADY_USED, request);
    }

    @ExceptionHandler(GuestDiaryClaimNotFoundException.class)
    ResponseEntity<ProblemDetail> handleGuestDiaryClaimNotFound(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_DIARY_CLAIM_NOT_FOUND, request);
    }

    @ExceptionHandler(GuestDiaryAlreadyClaimedException.class)
    ResponseEntity<ProblemDetail> handleGuestDiaryAlreadyClaimed(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_DIARY_ALREADY_CLAIMED, request);
    }

    @ExceptionHandler(GuestDiaryClaimLimitExceededException.class)
    ResponseEntity<ProblemDetail> handleGuestDiaryClaimLimitExceeded(HttpServletRequest request) {
        return createResponse(ErrorType.GUEST_DIARY_CLAIM_LIMIT_EXCEEDED, request);
    }

    @ExceptionHandler(GuestDiaryClaimForbiddenException.class)
    ResponseEntity<ProblemDetail> handleGuestDiaryClaimForbidden(HttpServletRequest request) {
        return createResponse(ErrorType.FORBIDDEN, request);
    }

    @ExceptionHandler(DailyGenerationLimitExceededException.class)
    ResponseEntity<ProblemDetail> handleDailyGenerationLimitExceeded(
            DailyGenerationLimitExceededException exception,
            HttpServletRequest request
    ) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.RETRY_AFTER, Long.toString(exception.retryAfterSeconds()));
        ProblemDetail problemDetail = problemDetailFactory.create(
                ErrorType.DAILY_GENERATION_LIMIT_EXCEEDED,
                request
        );
        return new ResponseEntity<>(problemDetail, headers, HttpStatus.TOO_MANY_REQUESTS);
    }

    @ExceptionHandler(DiaryGenerationFailedException.class)
    ResponseEntity<ProblemDetail> handleDiaryGenerationFailed(
            DiaryGenerationFailedException exception,
            HttpServletRequest request
    ) {
        return createGenerationFailureResponse(ErrorType.from(exception.errorCode()), exception.guest(), request);
    }

    @ExceptionHandler(AiGenerationException.class)
    ResponseEntity<ProblemDetail> handleAiGeneration(
            AiGenerationException exception,
            HttpServletRequest request
    ) {
        return createGenerationFailureResponse(ErrorType.from(exception), false, request);
    }

    @ExceptionHandler(ImageStorageException.class)
    ResponseEntity<ProblemDetail> handleImageStorage(HttpServletRequest request) {
        return createResponse(ErrorType.IMAGE_STORAGE_ERROR, request);
    }

    @ExceptionHandler(ProfileImageCapacityExceededException.class)
    ResponseEntity<ProblemDetail> handleProfileImageCapacityExceeded(HttpServletRequest request) {
        return createResponse(ErrorType.PROFILE_IMAGE_CAPACITY_EXCEEDED, request);
    }

    @ExceptionHandler(ProfileImageStorageException.class)
    ResponseEntity<ProblemDetail> handleProfileImageStorage(
            ProfileImageStorageException exception,
            HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.PROFILE_IMAGE_STORAGE_ERROR, exception, request);
        return createResponse(ErrorType.PROFILE_IMAGE_STORAGE_ERROR, request);
    }

    @ExceptionHandler(GenerationCapacityExceededException.class)
    ResponseEntity<ProblemDetail> handleGenerationCapacityExceeded(HttpServletRequest request) {
        return createResponse(ErrorType.GENERATION_CAPACITY_EXCEEDED, request);
    }

    @ExceptionHandler(GenerationUnavailableException.class)
    ResponseEntity<ProblemDetail> handleGenerationUnavailable(
            GenerationUnavailableException exception,
            HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.GENERATION_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.GENERATION_UNAVAILABLE, request);
    }

    @ExceptionHandler(DiarySourceTextWriteException.class)
    ResponseEntity<ProblemDetail> handleDiarySourceTextWrite(
            DiarySourceTextWriteException exception, HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.DIARY_SOURCE_TEXT_WRITE_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.DIARY_SOURCE_TEXT_WRITE_UNAVAILABLE, request);
    }

    @ExceptionHandler(DiarySourceTextCryptoException.class)
    ResponseEntity<ProblemDetail> handleDiarySourceTextRead(
            DiarySourceTextCryptoException exception, HttpServletRequest request
    ) {
        apiExceptionLogger.error(ErrorType.DIARY_SOURCE_TEXT_READ_UNAVAILABLE, exception, request);
        return createResponse(ErrorType.DIARY_SOURCE_TEXT_READ_UNAVAILABLE, request);
    }

    @ExceptionHandler(RuntimeException.class)
    ResponseEntity<ProblemDetail> handleUnexpected(
            RuntimeException exception,
            HttpServletRequest request
    ) {
        if (isLockTimeout(exception)) {
            apiExceptionLogger.error(ErrorType.DATABASE_LOCK_TIMEOUT, exception, request);
            return createResponse(ErrorType.DATABASE_LOCK_TIMEOUT, request);
        }
        apiExceptionLogger.error(ErrorType.INTERNAL_SERVER_ERROR, exception, request);
        return createResponse(ErrorType.INTERNAL_SERVER_ERROR, request);
    }

    private ResponseEntity<ProblemDetail> createGenerationFailureResponse(
            ErrorType errorType,
            boolean guest,
            HttpServletRequest request
    ) {
        ProblemDetail problemDetail = problemDetailFactory.create(errorType, request);
        problemDetail.setProperty("action", GenerationErrorAction.forFailure(errorType, guest));
        return ResponseEntity.status(errorType.status()).body(problemDetail);
    }

    private static boolean isLockTimeout(Throwable exception) {
        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql && "55P03".equals(sql.getSQLState())) {
                return true;
            }
        }
        return false;
    }

    @Override
    protected @Nullable ResponseEntity<Object> handleHttpMessageNotWritable(
            HttpMessageNotWritableException exception,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request
    ) {
        if (DisconnectedClientHelper.isClientDisconnectedException(exception)) {
            logger.debug("event=client_disconnected exceptionType=HttpMessageNotWritableException");
            return null;
        }
        return super.handleHttpMessageNotWritable(exception, headers, statusCode, request);
    }

    @Override
    protected @Nullable ResponseEntity<Object> handleExceptionInternal(
            Exception exception,
            @Nullable Object body,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request
    ) {
        if (statusCode.is5xxServerError()) {
            apiExceptionLogger.error(statusCode, exception, extractRequest(request));
        }
        return super.handleExceptionInternal(exception, body, headers, statusCode, request);
    }

    @Override
    protected ResponseEntity<Object> createResponseEntity(
            @Nullable Object body,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request
    ) {
        ProblemDetail problemDetail = (ProblemDetail) Objects.requireNonNull(
                body,
                "Spring MVC 오류 응답 본문은 필수입니다."
        );
        return new ResponseEntity<>(
                problemDetailFactory.enrichFrameworkError(
                        problemDetail,
                        statusCode,
                        extractRequest(request)
                ),
                headers,
                statusCode
        );
    }

    private ResponseEntity<ProblemDetail> createResponse(
            ErrorType errorType,
            HttpServletRequest request
    ) {
        return createResponse(errorType, request, List.of());
    }

    private ResponseEntity<ProblemDetail> createResponse(
            ErrorType errorType,
            HttpServletRequest request,
            List<FieldValidationError> errors
    ) {
        return ResponseEntity
                .status(errorType.status())
                .body(problemDetailFactory.create(errorType, request, errors));
    }

    private ResponseEntity<Object> createValidationResponse(
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        return new ResponseEntity<>(
                problemDetailFactory.create(
                        ErrorType.VALIDATION_ERROR,
                        extractRequest(request)
                ),
                headers,
                status
        );
    }

    private static HttpServletRequest extractRequest(WebRequest request) {
        return ((ServletWebRequest) request).getRequest();
    }
}
