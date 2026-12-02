package com.harudle.character.domain;

import com.harudle.character.domain.exception.InvalidCharacterException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

/**
 * 회원이 등록한 캐릭터다. 주인공과 자주 나오는 인물, 반려동물의 이름, 별칭과 외형 설명을 둔다.
 *
 * <p>외형 설명은 사용자가 쓴 한국어 원문이다. 그림에는 저장 시 영어로 나눠 바꾼 외형, 머리와 기본 의상만 쓴다.
 * 반려동물은 어떤 동물인지 알아야 그릴 수 있으므로 외형 설명이 필수다.
 *
 * <p>이름과 별칭은 스토리보드 요청의 등록 캐릭터 목록에 그대로 들어가므로 프롬프트 구조를 바꾸는 문자를 막는다.
 * {@code version}은 동시 수정 충돌 검사와 생성 작업의 후보 스냅샷에 함께 쓴다.
 */
@Entity
@Table(name = "user_characters")
public class UserCharacter {

    public static final int MAX_NAME_LENGTH = 20;
    public static final int MAX_ALIAS_COUNT = 10;
    public static final int MAX_APPEARANCE_TEXT_LENGTH = 150;
    static final String UNKNOWN_PET_NOTE = "어떤 동물인지 알 수 있게 적어 주세요.";
    static final String NOTHING_DRAWABLE_NOTE = "그림에 반영할 외형이 없어 기본 모습으로 그려요.";
    private static final String FORBIDDEN_NAME_CHARACTERS = "<>|,";

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CharacterRole role;

    @Column(nullable = false, length = MAX_NAME_LENGTH)
    private String name;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> aliases;

    @Column(name = "appearance_text", length = MAX_APPEARANCE_TEXT_LENGTH)
    private String appearanceText;

    @Enumerated(EnumType.STRING)
    @Column(name = "appearance_status", nullable = false, length = 20)
    private AppearanceStatus appearanceStatus;

    @Column(name = "appearance_note", length = AppearanceTranslation.MAX_NOTE_LENGTH)
    private String appearanceNote;

    @Column(name = "prompt_appearance", length = AppearanceTranslation.MAX_APPEARANCE_LENGTH)
    private String promptAppearance;

    @Column(name = "prompt_hair", length = AppearanceTranslation.MAX_HAIR_LENGTH)
    private String promptHair;

    @Column(name = "prompt_outfit", length = AppearanceTranslation.MAX_OUTFIT_LENGTH)
    private String promptOutfit;

    @Version
    @Column(nullable = false)
    private Long version;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected UserCharacter() {
    }

    public UserCharacter(
            UUID userId,
            CharacterRole role,
            String name,
            List<String> aliases,
            String appearanceText
    ) {
        this.id = UUID.randomUUID();
        this.userId = Objects.requireNonNull(userId, "회원 ID는 필수입니다.");
        apply(role, name, aliases, appearanceText);
        resetAppearanceTranslation();
    }

    /**
     * 캐릭터를 전체 수정한다. 외형 설명 원문이나 사람·반려동물 구분이 바뀌면 이전 변환 결과를 지우고
     * 다시 변환할 때까지 기본 모습으로 그린다.
     */
    public void update(CharacterRole role, String name, List<String> aliases, String appearanceText) {
        String previousAppearanceText = this.appearanceText;
        boolean previousPet = this.role.pet();
        apply(role, name, aliases, appearanceText);
        if (!Objects.equals(previousAppearanceText, this.appearanceText) || previousPet != this.role.pet()) {
            resetAppearanceTranslation();
        }
    }

    /** 변환이 필요한 외형 설명이 있는지 여부다. 변환에 실패했던 설명도 다음 저장 때 다시 변환한다. */
    public boolean needsAppearanceTranslation() {
        return appearanceStatus == AppearanceStatus.PENDING;
    }

    /**
     * 외형 설명의 변환 결과를 저장한다. 변환하는 동안 원문이나 사람·반려동물 구분이 바뀌었을 수 있으므로
     * 변환에 쓴 원문과 구분이 지금과 같을 때만 저장한다. 다르면 결과를 버리고 변환 대기 상태를 유지한다.
     * 저장했으면 true를 반환한다.
     *
     * <p>반려동물은 머리와 의상을 쓰지 않으며, 어떤 동물인지 나오지 않으면 반영하지 않는다.
     */
    public boolean applyAppearanceTranslation(
            String sourceText,
            boolean translatedAsPet,
            AppearanceTranslation translation
    ) {
        if (appearanceText == null || !appearanceText.equals(sourceText) || translatedAsPet != role.pet()) {
            return false;
        }
        Objects.requireNonNull(translation, "외형 변환 결과는 필수입니다.");
        AppearanceTranslation result = translation;
        if (!translation.applied() && translation.note() == null) {
            result = AppearanceTranslation.rejected(NOTHING_DRAWABLE_NOTE);
        }
        if (role.pet() && translation.applied()) {
            result = translation.appearance() == null
                    ? AppearanceTranslation.rejected(UNKNOWN_PET_NOTE)
                    : new AppearanceTranslation(true, translation.appearance(), null, null, translation.note());
        }
        this.appearanceStatus = result.applied() ? AppearanceStatus.APPLIED : AppearanceStatus.REJECTED;
        this.promptAppearance = result.appearance();
        this.promptHair = result.hair();
        this.promptOutfit = result.outfit();
        this.appearanceNote = result.note();
        return true;
    }

    private void resetAppearanceTranslation() {
        this.promptAppearance = null;
        this.promptHair = null;
        this.promptOutfit = null;
        this.appearanceNote = null;
        this.appearanceStatus = appearanceText == null ? AppearanceStatus.NONE : AppearanceStatus.PENDING;
    }

    /** 일기 본문에서 이 캐릭터를 찾을 때 쓰는 이름과 별칭이다. */
    public List<String> namesForMatching() {
        List<String> names = new ArrayList<>();
        names.add(name);
        names.addAll(aliases);
        return List.copyOf(names);
    }

    private void apply(
            CharacterRole role,
            String name,
            List<String> aliases,
            String appearanceText
    ) {
        if (role == null) {
            throw new InvalidCharacterException("role", "캐릭터 관계는 필수입니다.");
        }
        String normalizedName = normalizeName(name, "name", "캐릭터 이름");
        List<String> normalizedAliases = normalizeAliases(aliases, normalizedName);
        String normalizedAppearance = normalizeAppearanceText(appearanceText);
        if (role.pet() && normalizedAppearance == null) {
            throw new InvalidCharacterException("appearance", "반려동물은 어떤 동물인지 외형에 적어 주세요.");
        }
        this.role = role;
        this.name = normalizedName;
        this.aliases = normalizedAliases;
        this.appearanceText = normalizedAppearance;
    }

    private static String normalizeName(String rawName, String field, String subject) {
        if (rawName == null || rawName.isBlank()) {
            throw new InvalidCharacterException(field, "%s은 필수입니다.".formatted(subject));
        }
        String normalized = Normalizer.normalize(rawName.strip(), Normalizer.Form.NFC);
        if (normalized.codePointCount(0, normalized.length()) > MAX_NAME_LENGTH) {
            throw new InvalidCharacterException(field,
                    "%s은 %d자 이하여야 합니다.".formatted(subject, MAX_NAME_LENGTH));
        }
        if (normalized.chars().anyMatch(Character::isISOControl)) {
            throw new InvalidCharacterException(field, "%s은 한 줄이어야 합니다.".formatted(subject));
        }
        if (normalized.chars().anyMatch(character -> FORBIDDEN_NAME_CHARACTERS.indexOf(character) >= 0)) {
            throw new InvalidCharacterException(field,
                    "%s에는 %s 문자를 사용할 수 없습니다.".formatted(subject, FORBIDDEN_NAME_CHARACTERS));
        }
        return normalized;
    }

    private static List<String> normalizeAliases(List<String> rawAliases, String name) {
        if (rawAliases == null) {
            return List.of();
        }
        if (rawAliases.size() > MAX_ALIAS_COUNT) {
            throw new InvalidCharacterException("aliases",
                    "별칭은 최대 %d개까지 등록할 수 있습니다.".formatted(MAX_ALIAS_COUNT));
        }
        LinkedHashSet<String> aliases = new LinkedHashSet<>();
        for (String rawAlias : rawAliases) {
            String alias = normalizeName(rawAlias, "aliases", "캐릭터 별칭");
            if (!alias.equals(name) && !aliases.add(alias)) {
                throw new InvalidCharacterException("aliases", "같은 별칭을 두 번 등록할 수 없습니다.");
            }
        }
        aliases.remove(name);
        return List.copyOf(aliases);
    }

    private static String normalizeAppearanceText(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return null;
        }
        String normalized = Normalizer.normalize(rawText.strip(), Normalizer.Form.NFC);
        if (normalized.codePointCount(0, normalized.length()) > MAX_APPEARANCE_TEXT_LENGTH) {
            throw new InvalidCharacterException("appearance",
                    "외형은 %d자 이하여야 합니다.".formatted(MAX_APPEARANCE_TEXT_LENGTH));
        }
        if (normalized.chars().anyMatch(Character::isISOControl)) {
            throw new InvalidCharacterException("appearance", "외형은 한 줄이어야 합니다.");
        }
        return normalized;
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public CharacterRole getRole() {
        return role;
    }

    public String getName() {
        return name;
    }

    public List<String> getAliases() {
        return List.copyOf(aliases);
    }

    public String getAppearanceText() {
        return appearanceText;
    }

    public AppearanceStatus getAppearanceStatus() {
        return appearanceStatus;
    }

    public String getAppearanceNote() {
        return appearanceNote;
    }

    public String getPromptAppearance() {
        return promptAppearance;
    }

    public String getPromptHair() {
        return promptHair;
    }

    public String getPromptOutfit() {
        return promptOutfit;
    }

    public Long getVersion() {
        return version;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
