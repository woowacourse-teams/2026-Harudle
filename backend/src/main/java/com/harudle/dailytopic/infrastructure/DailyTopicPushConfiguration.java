package com.harudle.dailytopic.infrastructure;

import com.harudle.dailytopic.service.DailyTopicDispatchService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/** FCM과 추천 주제 설정이 모두 켜져 있을 때만 발송 작업을 만든다. 주제 등록 API는 설정과 관계없이 동작한다. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(prefix = "harudle.push", name = {"fcm.enabled", "daily-topic.enabled"}, havingValue = "true")
class DailyTopicPushConfiguration {

    @Bean
    ThreadPoolTaskScheduler dailyTopicTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("daily-topic-");
        return scheduler;
    }

    @Bean
    DailyTopicPushScheduler dailyTopicPushScheduler(DailyTopicDispatchService dispatchService) {
        return new DailyTopicPushScheduler(dispatchService);
    }
}
