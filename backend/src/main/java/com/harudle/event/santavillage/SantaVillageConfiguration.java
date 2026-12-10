package com.harudle.event.santavillage;

import com.harudle.event.santavillage.domain.SantaVillageSchedule;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(SantaVillageSchedule.class)
class SantaVillageConfiguration {
}
