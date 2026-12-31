package com.harudle.search.service;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

public final class SearchRetryPolicy {

    private final List<Duration> delays;

    public SearchRetryPolicy(List<Duration> delays) {
        if (delays.isEmpty() || delays.stream().anyMatch(delay -> delay.isNegative() || delay.isZero())) {
            throw new IllegalArgumentException("재시도 대기 시간은 하나 이상이고 모두 양수여야 합니다.");
        }
        this.delays = List.copyOf(delays);
    }

    /** attempt는 1부터 센다. 비어 있으면 더 시도하지 않는다. */
    public Optional<Duration> delayAfter(int attempt) {
        if (attempt < 1) {
            throw new IllegalArgumentException("attempt는 1 이상이어야 합니다.");
        }
        return attempt <= delays.size() ? Optional.of(delays.get(attempt - 1)) : Optional.empty();
    }
}
