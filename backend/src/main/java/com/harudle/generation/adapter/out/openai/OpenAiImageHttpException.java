package com.harudle.generation.adapter.out.openai;

/** 이미지 API의 HTTP 오류 응답에서 진단에 필요한 식별값만 담는다. 오류 메시지와 응답 원문은 담지 않는다. */
final class OpenAiImageHttpException extends IllegalStateException {

    private final int statusCode;
    private final String errorCode;
    private final String requestId;

    OpenAiImageHttpException(int statusCode, String errorCode, String requestId) {
        super("OpenAI API HTTP " + statusCode);
        this.statusCode = statusCode;
        this.errorCode = errorCode;
        this.requestId = requestId;
    }

    int statusCode() {
        return statusCode;
    }

    String errorCode() {
        return errorCode;
    }

    String requestId() {
        return requestId;
    }
}
