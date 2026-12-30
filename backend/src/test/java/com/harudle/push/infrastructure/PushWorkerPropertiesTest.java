package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

class PushWorkerPropertiesTest {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(PropertiesConfiguration.class);

    @Test
    @DisplayName("설정이 없으면 푸시 워커는 4개다")
    void defaultsToFourWorkers() {
        assertThat(new PushWorkerProperties(null).count()).isEqualTo(4);
    }

    @Test
    @DisplayName("설정한 워커 수를 읽는다")
    void bindsConfiguredCount() {
        contextRunner.withPropertyValues("harudle.push.worker.count=6")
                .run(context -> assertThat(context.getBean(PushWorkerProperties.class).count()).isEqualTo(6));
    }

    @Test
    @DisplayName("워커 수가 1 미만이면 앱 시작 단계에서 거절한다")
    void rejectsCountBelowOne() {
        assertThatThrownBy(() -> new PushWorkerProperties(0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PushWorkerProperties(-1)).isInstanceOf(IllegalArgumentException.class);
        contextRunner.withPropertyValues("harudle.push.worker.count=0")
                .run(context -> assertThat(context).hasFailed());
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(PushWorkerProperties.class)
    static class PropertiesConfiguration {
    }
}
