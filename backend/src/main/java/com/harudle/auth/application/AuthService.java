package com.harudle.auth.application;

import com.harudle.common.persistence.DeadlockRetryingTransactions;
import java.time.Instant;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final RefreshTokenService refreshTokenService;
    private final AccessTokenService accessTokenService;
    private final DeadlockRetryingTransactions transactions;

    public AuthService(
            RefreshTokenService refreshTokenService,
            AccessTokenService accessTokenService,
            DeadlockRetryingTransactions transactions
    ) {
        this.refreshTokenService = refreshTokenService;
        this.accessTokenService = accessTokenService;
        this.transactions = transactions;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public RefreshedTokens refresh(String rawRefreshToken, Instant now) {
        Objects.requireNonNull(rawRefreshToken, "rawRefreshToken은 필수입니다.");
        Objects.requireNonNull(now, "now는 필수입니다.");

        RotatedRefreshToken rotatedRefreshToken = refreshTokenService.rotate(
                rawRefreshToken,
                now
        );
        IssuedAccessToken issuedAccessToken = accessTokenService.issue(
                rotatedRefreshToken.userId(),
                rotatedRefreshToken.sessionId(),
                now
        );

        return new RefreshedTokens(
                issuedAccessToken,
                rotatedRefreshToken.issuedRefreshToken()
        );
    }

    /** 세션 종료와 미발송 푸시 취소가 교착 상태로 중단되면 트랜잭션 전체를 다시 실행한다. */
    public void logout(String rawRefreshToken, Instant now) {
        Objects.requireNonNull(rawRefreshToken, "rawRefreshToken은 필수입니다.");
        Objects.requireNonNull(now, "now는 필수입니다.");

        transactions.run(Isolation.READ_COMMITTED, () -> refreshTokenService.revoke(rawRefreshToken, now));
    }
}
