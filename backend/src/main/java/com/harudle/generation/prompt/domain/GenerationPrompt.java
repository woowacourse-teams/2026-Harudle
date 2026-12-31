package com.harudle.generation.prompt.domain;

import com.harudle.common.validation.TextValidator;
import com.harudle.generation.diary.domain.ImageObjectKeyPolicy;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "generation_prompts")
public class GenerationPrompt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "storyboard_prompt_text", nullable = false, columnDefinition = "TEXT")
    private String storyboardPromptText;

    @Column(name = "image_style_prompt_text", nullable = false, columnDefinition = "TEXT")
    private String imageStylePromptText;

    @Column(name = "image_asset_object_key", nullable = false, length = ImageObjectKeyPolicy.MAX_UTF8_BYTES)
    private String imageAssetObjectKey;

    /** 등록 캐릭터를 쓰는 생성의 스토리보드 프롬프트. 등장인물 구조 응답 형식을 사용한다. */
    @Column(name = "cast_storyboard_prompt_text", columnDefinition = "TEXT")
    private String castStoryboardPromptText;

    /** 등록 캐릭터를 쓰는 생성의 이미지 화풍 프롬프트. 등록 캐릭터의 머리 예외 규칙을 담는다. */
    @Column(name = "cast_image_style_prompt_text", columnDefinition = "TEXT")
    private String castImageStylePromptText;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected GenerationPrompt() {
    }

    public GenerationPrompt(
            String storyboardPromptText,
            String imageStylePromptText,
            String imageAssetObjectKey
    ) {
        this.storyboardPromptText = TextValidator.normalizeRequired(
                storyboardPromptText,
                "스토리보드 프롬프트는 필수입니다."
        );
        this.imageStylePromptText = TextValidator.normalizeRequired(
                imageStylePromptText,
                "이미지 스타일 프롬프트는 필수입니다."
        );
        this.imageAssetObjectKey = ImageObjectKeyPolicy.normalizeRequired(
                imageAssetObjectKey,
                "이미지 에셋 Object Key"
        );
    }

    public GenerationPrompt(
            String storyboardPromptText,
            String imageStylePromptText,
            String imageAssetObjectKey,
            String castStoryboardPromptText,
            String castImageStylePromptText
    ) {
        this(storyboardPromptText, imageStylePromptText, imageAssetObjectKey);
        boolean hasCastStoryboard = castStoryboardPromptText != null && !castStoryboardPromptText.isBlank();
        boolean hasCastImageStyle = castImageStylePromptText != null && !castImageStylePromptText.isBlank();
        if (hasCastStoryboard != hasCastImageStyle) {
            throw new IllegalArgumentException("등록 캐릭터용 스토리보드와 이미지 스타일 프롬프트는 함께 지정해야 합니다.");
        }
        this.castStoryboardPromptText = hasCastStoryboard ? castStoryboardPromptText.strip() : null;
        this.castImageStylePromptText = hasCastImageStyle ? castImageStylePromptText.strip() : null;
    }

    /** 이 프롬프트 버전이 등록 캐릭터를 쓰는 생성을 지원하는지 여부다. */
    public boolean supportsCast() {
        return castStoryboardPromptText != null && castImageStylePromptText != null;
    }

    public String getCastStoryboardPromptText() {
        return castStoryboardPromptText;
    }

    public String getCastImageStylePromptText() {
        return castImageStylePromptText;
    }

    public Long getId() {
        return id;
    }

    public String getStoryboardPromptText() {
        return storyboardPromptText;
    }

    public String getImageStylePromptText() {
        return imageStylePromptText;
    }

    public String getImageAssetObjectKey() {
        return imageAssetObjectKey;
    }
}
