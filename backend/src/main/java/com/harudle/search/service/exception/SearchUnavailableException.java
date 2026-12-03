package com.harudle.search.service.exception;

public class SearchUnavailableException extends RuntimeException {

    public SearchUnavailableException() {
        super("search index is not ready");
    }
}
