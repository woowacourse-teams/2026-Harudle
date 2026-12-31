package com.harudle.dailytopic.infrastructure;

import com.harudle.dailytopic.service.DailyTopicDispatchService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;

/** 오후 8시 정각에 발송 작업을 만든다. 서버가 꺼져 있었거나 실패했으면 9시 전까지 1분마다 다시 시도한다. */
class DailyTopicPushScheduler {

    private static final Logger log = LoggerFactory.getLogger(DailyTopicPushScheduler.class);

    private final DailyTopicDispatchService dispatchService;

    DailyTopicPushScheduler(DailyTopicDispatchService dispatchService) {
        this.dispatchService = dispatchService;
    }

    @Scheduled(cron = "0 * 20 * * *", zone = "Asia/Seoul", scheduler = "dailyTopicTaskScheduler")
    void dispatch() {
        try {
            dispatchService.dispatchToday()
                    .ifPresent(jobs -> log.info("event=daily_topic_push_queued jobs={}", jobs));
        } catch (RuntimeException exception) {
            log.error("event=daily_topic_push_failed exceptionType={}", exception.getClass().getSimpleName());
            throw exception;
        }
    }
}
