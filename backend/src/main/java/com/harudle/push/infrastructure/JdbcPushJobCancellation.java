package com.harudle.push.infrastructure;

import com.harudle.push.service.port.PushJobCancellation;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 기기 등록 해제, 세션 종료, UNREGISTERED 응답에 따른 미발송 작업 취소다. 호출자가 3단계 잠금을 먼저 얻는다. */
@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class JdbcPushJobCancellation implements PushJobCancellation {

    private static final String BY_REGISTRATION = "o.push_registration_id = :registrationId AND "
            + UnsentJobUpdate.UNSENT;
    private static final String BY_SESSION = "o.push_registration_id IN "
            + "(SELECT r.id FROM push_registrations r WHERE r.session_id = :sessionId) AND "
            + UnsentJobUpdate.UNSENT;

    private final UnsentJobUpdate unsentJobs;

    public JdbcPushJobCancellation(JdbcTemplate jdbc) {
        this.unsentJobs = new UnsentJobUpdate(jdbc);
    }

    @Override
    public int cancelByRegistration(UUID registrationId, Instant now) {
        Objects.requireNonNull(registrationId, "registrationId는 필수입니다.");
        Objects.requireNonNull(now, "now는 필수입니다.");
        return unsentJobs.apply(BY_REGISTRATION, UnsentJobUpdate.CANCEL,
                Map.of("registrationId", registrationId), now);
    }

    @Override
    public int cancelBySession(UUID sessionId, Instant now) {
        Objects.requireNonNull(sessionId, "sessionId는 필수입니다.");
        Objects.requireNonNull(now, "now는 필수입니다.");
        return unsentJobs.apply(BY_SESSION, UnsentJobUpdate.CANCEL, Map.of("sessionId", sessionId), now);
    }
}
