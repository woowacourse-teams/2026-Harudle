package com.harudle.generation.diary.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.auth.domain.User;
import com.harudle.auth.infrastructure.UserRepository;
import com.harudle.diary.domain.Diary;
import com.harudle.diary.repository.DiaryRepository;
import com.harudle.generation.diary.repository.DiaryGenerationRepository;
import com.harudle.generation.prompt.domain.GenerationPrompt;
import com.harudle.generation.prompt.repository.GenerationPromptRepository;
import com.harudle.support.DiarySourceTextTestSupport;
import com.harudle.support.ServiceIntegrationTestSupport;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@Transactional
class CastSnapshotPersistenceTest extends ServiceIntegrationTestSupport {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private DiaryRepository diaryRepository;

    @Autowired
    private DiaryGenerationRepository diaryGenerationRepository;

    @Autowired
    private GenerationPromptRepository generationPromptRepository;

    @Autowired
    private EntityManager entityManager;

    @Test
    @DisplayName("등록 캐릭터용 프롬프트와 생성의 후보 스냅샷을 JSON으로 저장하고 다시 읽는다")
    void persistCastPromptsAndSnapshot() {
        UUID userId = userRepository.save(new User(null, "스냅샷 테스트", Instant.parse("2026-12-01T00:00:00Z"))).getId();
        GenerationPrompt prompt = generationPromptRepository.saveAndFlush(new GenerationPrompt(
                "스토리보드", "화풍", "references/style.png", "등장인물 스토리보드", "등장인물 화풍"));
        Diary diary = diaryRepository.saveAndFlush(Diary.create(userId, LocalDate.of(2026, 12, 1),
                "민지랑 떡볶이를 먹었다.", DiarySourceTextTestSupport.cipher()));
        CastSnapshotEntry entry = new CastSnapshotEntry("c1", UUID.randomUUID(), 2L, "민지", "friend",
                List.of("민지랑"), "human-form; small beret", "navy striped shirt", "long high ponytail, black hair");
        DiaryGeneration generation = DiaryGeneration.pending(diary.getId(), prompt.getId(), UUID.randomUUID(),
                "a".repeat(64), null);
        generation.attachCastSnapshot(List.of(entry));
        diaryGenerationRepository.saveAndFlush(generation);
        entityManager.clear();

        DiaryGeneration saved = diaryGenerationRepository.findById(generation.getId()).orElseThrow();
        GenerationPrompt savedPrompt = generationPromptRepository.findFirstByOrderByIdDesc().orElseThrow();

        assertThat(saved.getCastSnapshot()).containsExactly(entry);
        assertThat(savedPrompt.supportsCast()).isTrue();
        assertThat(savedPrompt.getCastStoryboardPromptText()).isEqualTo("등장인물 스토리보드");
    }

    @Test
    @DisplayName("등록 캐릭터를 쓰지 않는 생성은 스냅샷 없이 저장한다")
    void persistGenerationWithoutSnapshot() {
        UUID userId = userRepository.save(new User(null, "스냅샷 없음", Instant.parse("2026-12-01T00:00:00Z"))).getId();
        GenerationPrompt prompt = generationPromptRepository.saveAndFlush(new GenerationPrompt(
                "스토리보드", "화풍", "references/style.png"));
        Diary diary = diaryRepository.saveAndFlush(Diary.create(userId, LocalDate.of(2026, 12, 1),
                "혼자 산책했다.", DiarySourceTextTestSupport.cipher()));
        DiaryGeneration generation = DiaryGeneration.pending(diary.getId(), prompt.getId(), UUID.randomUUID(),
                "a".repeat(64), null);
        generation.attachCastSnapshot(List.of());
        diaryGenerationRepository.saveAndFlush(generation);
        entityManager.clear();

        Object raw = entityManager.createNativeQuery("SELECT cast_snapshot FROM diary_generations WHERE id = :id")
                .setParameter("id", generation.getId())
                .getSingleResult();

        assertThat(raw).isNull();
        assertThat(diaryGenerationRepository.findById(generation.getId()).orElseThrow().getCastSnapshot()).isEmpty();
    }

    @Test
    @DisplayName("등록 캐릭터용 프롬프트는 DB에서도 두 값을 함께 저장해야 한다")
    void rejectHalfCastPromptInDatabase() {
        assertThatThrownBy(() -> entityManager.createNativeQuery("""
                        INSERT INTO generation_prompts (
                            storyboard_prompt_text, image_style_prompt_text, image_asset_object_key,
                            cast_storyboard_prompt_text
                        ) VALUES ('스토리보드', '화풍', 'references/style.png', '등장인물 스토리보드')
                        """).executeUpdate())
                .rootCause()
                .hasMessageContaining("ck_generation_prompts_cast_pair");
    }

    @Test
    @DisplayName("등록 캐릭터용 프롬프트는 공백뿐인 값으로 저장할 수 없다")
    void rejectBlankCastPromptInDatabase() {
        assertThatThrownBy(() -> entityManager.createNativeQuery("""
                        INSERT INTO generation_prompts (
                            storyboard_prompt_text, image_style_prompt_text, image_asset_object_key,
                            cast_storyboard_prompt_text, cast_image_style_prompt_text
                        ) VALUES ('스토리보드', '화풍', 'references/style.png', E'\\n  ', '등장인물 화풍')
                        """).executeUpdate())
                .rootCause()
                .hasMessageContaining("ck_generation_prompts_cast_pair");
    }
}
