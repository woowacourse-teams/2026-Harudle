package com.harudle.push.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.google.auth.oauth2.AccessToken;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.harudle.common.config.TimeConfiguration;
import com.harudle.feed.configuration.FeedUrlProperties;
import java.net.URI;
import java.util.Date;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class FirebaseMessagingConfigurationTest {
    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(FirebaseMessagingConfiguration.class, TimeConfiguration.class)
            .withBean(FeedUrlProperties.class,
                    () -> new FeedUrlProperties(URI.create("https://www.harudle.com/feeds")))
            .withBean("firebaseCredentials", GoogleCredentials.class,
                    () -> GoogleCredentials.create(new AccessToken("test", new Date(Long.MAX_VALUE))));

    @Test
    @DisplayName("FCM을 활성화하지 않으면 Firebase 인증 정보가 없어도 SDK를 초기화하지 않는다")
    void disabledByDefault() {
        contextRunner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).doesNotHaveBean(FirebaseApp.class);
            assertThat(context).doesNotHaveBean(FirebaseMessaging.class);
            assertThat(context).doesNotHaveBean(FcmFeedPushSender.class);
        });
    }

    @Test
    @DisplayName("FCM을 활성화하면 지정한 Firebase 프로젝트에 Admin SDK를 연결한다")
    void initializesWhenEnabled() {
        contextRunner.withPropertyValues(
                "harudle.push.fcm.enabled=true",
                "harudle.push.fcm.project-id=harudle-test"
        ).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(FirebaseApp.class);
            assertThat(context).hasSingleBean(FirebaseMessaging.class);
            assertThat(context).hasSingleBean(FcmFeedPushSender.class);
            assertThat(context).doesNotHaveBean(FakePushSender.class);
            var options = context.getBean(FirebaseApp.class).getOptions();
            assertThat(options.getProjectId()).isEqualTo("harudle-test");
            assertThat(options.getConnectTimeout()).isEqualTo(10_000);
            assertThat(options.getReadTimeout()).isEqualTo(30_000);
            assertThat(options.getWriteTimeout()).isEqualTo(10_000);
        });
    }

    @Test
    @DisplayName("FCM을 켰는데 Firebase 프로젝트 ID가 없으면 서버 시작을 거절한다")
    void rejectsMissingProjectId() {
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    @DisplayName("dev에서 가짜 발송을 고르면 Firebase를 초기화하지 않고 가짜 발송기만 등록한다")
    void usesFakeSenderOnDev() {
        contextRunner.withPropertyValues(
                "harudle.push.fcm.enabled=true",
                "harudle.push.sender.mode=fake",
                "harudle.push.sender.fake-latency-min=10ms",
                "harudle.push.sender.fake-latency-max=20ms",
                "DEPLOY_ENV=dev"
        ).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(PushSender.class);
            assertThat(context).hasSingleBean(FakePushSender.class);
            assertThat(context).doesNotHaveBean(FirebaseApp.class);
            assertThat(context).doesNotHaveBean(FirebaseMessaging.class);
            assertThat(context).doesNotHaveBean(FcmFeedPushSender.class);
        });
    }

    @Test
    @DisplayName("dev가 아니면 가짜 발송을 골랐을 때 서버 시작을 거절한다")
    void rejectsFakeSenderOutsideDev() {
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true", "harudle.push.sender.mode=fake",
                        "DEPLOY_ENV=prod")
                .run(context -> assertThat(context.getStartupFailure()).rootCause()
                        .hasMessageContaining("DEPLOY_ENV=dev"));
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true", "harudle.push.sender.mode=fake")
                .run(context -> assertThat(context.getStartupFailure()).rootCause()
                        .hasMessageContaining("DEPLOY_ENV=dev"));
    }

    @Test
    @DisplayName("발송 방식이나 가짜 지연값이 잘못되면 서버 시작을 거절한다")
    void rejectsInvalidSenderSettings() {
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true",
                        "harudle.push.fcm.project-id=harudle-test", "harudle.push.sender.mode=fcmm")
                .run(context -> assertThat(context.getStartupFailure()).rootCause()
                        .hasMessageContaining("fcmm"));
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true", "harudle.push.sender.mode=fake",
                        "harudle.push.sender.fake-latency-min=600ms", "harudle.push.sender.fake-latency-max=400ms",
                        "DEPLOY_ENV=dev")
                .run(context -> assertThat(context.getStartupFailure()).rootCause()
                        .hasMessageContaining("최소 지연보다 작을 수 없습니다"));
    }

    @Test
    @DisplayName("발송 방식이 빈 값이면 발송기를 만들지 않아 워커가 시작되지 않는다")
    void createsNoSenderForBlankMode() {
        contextRunner.withPropertyValues("harudle.push.fcm.enabled=true",
                        "harudle.push.fcm.project-id=harudle-test", "harudle.push.sender.mode=")
                .run(context -> assertThat(context).hasNotFailed().doesNotHaveBean(PushSender.class));
    }
}
