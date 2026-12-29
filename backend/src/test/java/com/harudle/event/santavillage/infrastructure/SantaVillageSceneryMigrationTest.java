package com.harudle.event.santavillage.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** V58은 이미 만든 마을을 기본 자리로 두고 이전 배포본의 INSERT를 깨지 않아야 한다. 이전 스키마가 필요해 DB를 분리한다. */
@Testcontainers(disabledWithoutDocker = true)
class SantaVillageSceneryMigrationTest {

    @Container
    private static final PostgreSQLContainer POSTGRESQL =
            new PostgreSQLContainer(DockerImageName.parse("postgres:18-alpine"));

    @Test
    @DisplayName("V58과 V59는 기존 마을과 이전 배포본이 만든 마을에 빈 객체를 채우고 객체가 아닌 값을 거절한다")
    void fillsEmptySceneryForExistingAndLegacyVillages() {
        flyway("57").clean();
        flyway("57").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(POSTGRESQL.getJdbcUrl(),
                POSTGRESQL.getUsername(), POSTGRESQL.getPassword()));
        UUID existing = legacyVillage(jdbc);

        assertThat(flyway("59").migrate().migrationsExecuted).isEqualTo(2);

        UUID legacy = legacyVillage(jdbc);
        for (UUID village : new UUID[] {existing, legacy}) {
            assertThat(jdbc.queryForObject("SELECT scenery::text FROM santa_villages WHERE id = ?", String.class,
                    village)).isEqualTo("{}");
        }
        assertThatThrownBy(() -> jdbc.update("UPDATE santa_villages SET scenery = '[]'::jsonb WHERE id = ?", legacy))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE santa_villages SET scenery = NULL WHERE id = ?", legacy))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(jdbc.queryForObject("""
                SELECT convalidated FROM pg_constraint WHERE conname = 'ck_santa_villages_scenery_object'
                """, Boolean.class)).isTrue();
    }

    // 이전 배포본의 SantaVillage INSERT는 scenery 열을 모른다.
    private static UUID legacyVillage(JdbcTemplate jdbc) {
        UUID owner = UUID.randomUUID();
        UUID village = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, name) VALUES (?, '주인')", owner);
        jdbc.update("""
                INSERT INTO santa_villages (id, owner_user_id, main_kind, main_look, main_yaw, created_at, updated_at)
                VALUES (?, ?, 'TEDDY', '{}'::jsonb, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """, village, owner);
        return village;
    }

    private static Flyway flyway(String target) {
        return Flyway.configure()
                .dataSource(POSTGRESQL.getJdbcUrl(), POSTGRESQL.getUsername(), POSTGRESQL.getPassword())
                .configuration(Map.of("flyway.postgresql.transactional.lock", "false"))
                .initSql("SET lock_timeout = '5s'; SET statement_timeout = '60s';")
                .group(false)
                .target(target)
                .cleanDisabled(false)
                .load();
    }
}
