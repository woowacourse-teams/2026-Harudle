package com.harudle.dailytopic.service;

import com.harudle.dailytopic.domain.DailyTopicSchedule;
import com.harudle.dailytopic.domain.DailyTopicSource;
import com.harudle.dailytopic.repository.DailyTopicRepository;
import com.harudle.dailytopic.service.exception.DailyTopicAlreadyRegisteredException;
import com.harudle.dailytopic.service.exception.DailyTopicRegistrationClosedException;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DailyTopicRegistrationService {

    private final DailyTopicRepository topics;
    private final Clock clock;

    public DailyTopicRegistrationService(DailyTopicRepository topics, @Qualifier("serviceClock") Clock clock) {
        this.topics = topics;
        this.clock = clock;
    }

    /** 새로 등록하면 true, 같은 내용이 이미 있으면 false를 돌려준다. 등록된 주제는 덮어쓰지 않는다. */
    @Transactional
    public boolean register(LocalDate date, String topic, String message) {
        if (!DailyTopicSchedule.isRegistrationOpen(date, clock.instant())) {
            throw new DailyTopicRegistrationClosedException();
        }
        if (topics.insertIfAbsent(date, topic, message, DailyTopicSource.REGISTERED)) {
            return true;
        }
        if (!topics.getForUpdate(date).hasSameContent(topic, message)) {
            throw new DailyTopicAlreadyRegisteredException();
        }
        return false;
    }
}
