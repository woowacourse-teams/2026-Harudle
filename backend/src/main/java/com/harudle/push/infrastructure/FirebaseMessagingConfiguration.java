package com.harudle.push.infrastructure;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import com.harudle.feed.configuration.FeedUrlProperties;
import java.io.IOException;
import java.time.Clock;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "harudle.push.fcm", name = "enabled", havingValue = "true")
@EnableConfigurationProperties({PushWorkerProperties.class, PushSenderProperties.class})
class FirebaseMessagingConfiguration {

    private static final Logger log = LoggerFactory.getLogger(FirebaseMessagingConfiguration.class);
    private static final String SENDER_MODE = "harudle.push.sender.mode";

    private final PushSenderProperties senderProperties;

    // 발송 방식은 아래 조건으로 고르지만, 오타나 잘못된 지연값도 서버 시작 때 거절하도록 설정을 먼저 묶는다.
    FirebaseMessagingConfiguration(PushSenderProperties senderProperties) {
        this.senderProperties = senderProperties;
    }

    @Bean(destroyMethod = "delete")
    @ConditionalOnProperty(name = SENDER_MODE, havingValue = "fcm", matchIfMissing = true)
    FirebaseApp firebaseApp(
            @Value("${harudle.push.fcm.project-id:}") String projectId,
            @Qualifier("firebaseCredentials") ObjectProvider<GoogleCredentials> credentialsProvider
    ) throws IOException {
        if (projectId.isBlank()) {
            throw new IllegalStateException("FCM 활성화 시 FIREBASE_PROJECT_ID가 필요합니다.");
        }
        GoogleCredentials credentials = credentialsProvider.getIfAvailable();
        if (credentials == null) {
            credentials = GoogleCredentials.getApplicationDefault();
        }
        return FirebaseApp.initializeApp(FirebaseOptions.builder()
                .setCredentials(credentials)
                .setProjectId(projectId)
                .setConnectTimeout(10_000)
                .setReadTimeout(30_000)
                .setWriteTimeout(10_000)
                .build(), "harudle-push");
    }

    @Bean
    @ConditionalOnProperty(name = SENDER_MODE, havingValue = "fcm", matchIfMissing = true)
    FirebaseMessaging firebaseMessaging(FirebaseApp firebaseApp) {
        return FirebaseMessaging.getInstance(firebaseApp);
    }

    @Bean
    @ConditionalOnProperty(name = SENDER_MODE, havingValue = "fcm", matchIfMissing = true)
    FcmFeedPushSender feedPushSender(FirebaseMessaging firebaseMessaging, FeedUrlProperties feedUrls,
                                     @Qualifier("serviceClock") Clock clock) {
        return new FcmFeedPushSender(firebaseMessaging, feedUrls, clock);
    }

    // 가짜 발송기는 Firebase를 초기화하지 않는다. dev가 아니면 조용히 넘어가지 않고 서버 시작을 거절한다.
    @Bean
    @ConditionalOnProperty(name = SENDER_MODE, havingValue = "fake")
    FakePushSender fakePushSender(@Value("${DEPLOY_ENV:}") String deployEnv) {
        if (!"dev".equals(deployEnv)) {
            throw new IllegalStateException("가짜 푸시 발송기는 DEPLOY_ENV=dev에서만 쓸 수 있습니다.");
        }
        log.warn("가짜 푸시 발송기를 사용합니다. FCM으로 보내지 않습니다. latencyMin={} latencyMax={}",
                senderProperties.fakeLatencyMin(), senderProperties.fakeLatencyMax());
        return new FakePushSender(senderProperties.fakeLatencyMin(), senderProperties.fakeLatencyMax());
    }

    @Bean
    ThreadPoolTaskScheduler pushTaskScheduler(PushWorkerProperties properties) {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(properties.count());
        scheduler.setThreadNamePrefix("push-worker-");
        return scheduler;
    }
}
