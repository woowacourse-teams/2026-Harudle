package com.harudle.dailytopic.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.harudle.dailytopic.service.DailyTopicDispatchService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class DailyTopicPushConfigurationTest {

    private final DailyTopicDispatchService dispatchService = mock(DailyTopicDispatchService.class);
    private final ApplicationContextRunner contexts = new ApplicationContextRunner()
            .withUserConfiguration(DailyTopicPushConfiguration.class)
            .withBean(DailyTopicDispatchService.class, () -> dispatchService);

    @ParameterizedTest
    @CsvSource({"true, true, 1", "true, false, 0", "false, true, 0", "false, false, 0"})
    @DisplayName("FCM과 추천 주제 설정이 모두 켜져 있을 때만 발송 스케줄러를 등록한다")
    void registersSchedulerOnlyWhenBothEnabled(boolean fcm, boolean dailyTopic, int expected) {
        contexts.withPropertyValues("harudle.push.fcm.enabled=" + fcm, "harudle.push.daily-topic.enabled=" + dailyTopic)
                .run(context -> assertThat(context).getBeans(DailyTopicPushScheduler.class).hasSize(expected));
    }

    @Test
    @DisplayName("설정이 없으면 발송 스케줄러를 등록하지 않는다")
    void isDisabledByDefault() {
        contexts.run(context -> assertThat(context).doesNotHaveBean(DailyTopicPushScheduler.class));
    }

    @Test
    @DisplayName("작업 생성이 실패하면 예외를 다시 던져 다음 실행에 맡긴다")
    void propagatesFailure() {
        RuntimeException failure = new IllegalStateException("작업 생성 실패");
        when(dispatchService.dispatchToday()).thenThrow(failure);

        assertThatThrownBy(new DailyTopicPushScheduler(dispatchService)::dispatch).isSameAs(failure);
    }
}
