package com.harudle.dailytopic.service;

import com.harudle.dailytopic.domain.DailyTopic;
import com.harudle.dailytopic.domain.DailyTopicSchedule;
import com.harudle.dailytopic.domain.DailyTopicSource;
import com.harudle.dailytopic.domain.FallbackDailyTopic;
import com.harudle.dailytopic.repository.DailyTopicRepository;
import com.harudle.push.service.port.DailyTopicPushOutbox;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.OptionalInt;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DailyTopicDispatchService {

    private final DailyTopicRepository topics;
    private final DailyTopicPushOutbox outbox;
    private final Clock clock;

    public DailyTopicDispatchService(DailyTopicRepository topics, DailyTopicPushOutbox outbox,
            @Qualifier("serviceClock") Clock clock) {
        this.topics = topics;
        this.outbox = outbox;
        this.clock = clock;
    }

    /**
     * 오늘의 주제를 확정하고 기기별 작업을 만든 뒤 작업 수를 돌려준다. 발송 시간이 아니거나 이미 만들었으면 비어 있다.
     * 주제 확정과 작업 생성, 완료 표시를 한 트랜잭션에 두어 중간에 실패하면 다음 실행이 처음부터 다시 처리한다.
     */
    @Transactional
    public OptionalInt dispatchToday() {
        Instant now = clock.instant();
        LocalDate today = DailyTopicSchedule.dateAt(now);
        if (!DailyTopicSchedule.isSendingTime(today, now)) {
            return OptionalInt.empty();
        }
        FallbackDailyTopic fallback = FallbackDailyTopic.of(today);
        topics.insertIfAbsent(today, fallback.topic(), fallback.message(), DailyTopicSource.FALLBACK);
        DailyTopic topic = topics.getForUpdate(today);
        if (topic.isDispatched()) {
            return OptionalInt.empty();
        }
        int jobs = outbox.enqueueDailyTopic(topic.id(), now, DailyTopicSchedule.endsAt(today));
        topics.markDispatched(topic.id(), now);
        return OptionalInt.of(jobs);
    }
}
