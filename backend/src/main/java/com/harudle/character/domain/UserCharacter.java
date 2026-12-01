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
 * 회원이 등록한 캐릭터다. 주인공과 자주 나오는 인물, 반려동물의 이름, 별칭과 외형을 둔다.
 *
 * <p>이름과 별칭은 스토리보드 요청의 등록 캐릭터 목록에 그대로 들어가므로 프롬프트 구조를 바꾸는 문자를 막는다.
 * {@code version}은 동시 수정 충돌 검사와 생성 작업의 후보 스냅샷에 함께 쓴다.
 */
@Entity
@Table(name = "user_characters")
public class UserCharacter {

    public static final int MAX_NAME_LENGTH = 20;
    public static final int MAX_ALIAS_COUNT = 10;
    public static final int MAX_EXTRA_DESCRIPTION_LENGTH = 50;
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

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private CharacterAppearance appearance;

    @Column(name = "extra_description", length = MAX_EXTRA_DESCRIPTION_LENGTH)
    private String extraDescription;

    @Column(name = "extra_description_en", length = 300)
    private String extraDescriptionEn;

    @Enumerated(EnumType.STRING)
    @Column(name = "extra_description_status", nullable = false, length = 20)
    private ExtraDescriptionStatus extraDescriptionStatus;

    @Column(name = "extra_description_note", length = ExtraDescriptionTranslation.MAX_NOTE_LENGTH)
    private String extraDescriptionNote;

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
            CharacterAppearance appearance,
            String extraDescription
    ) {
        this.id = UUID.randomUUID();
        this.userId = Objects.requireNonNull(userId, "회원 ID는 필수입니다.");
        apply(role, name, aliases, appearance, extraDescription);
        resetExtraDescriptionTranslation();
    }

    /**
     * 캐릭터를 전체 수정한다. 추가 특징 원문이나 사람·반려동물 구분이 바뀌면 이전 변환 결과를 지우고
     * 다시 변환할 때까지 그림에 반영하지 않는다.
     */
    public void update(
            CharacterRole role,
            String name,
            List<String> aliases,
            CharacterAppearance appearance,
            String extraDescription
    ) {
        String previousExtraDescription = this.extraDescription;
        boolean previousPet = this.role.pet();
        apply(role, name, aliases, appearance, extraDescription);
        if (!Objects.equals(previousExtraDescription, this.extraDescription) || previousPet != this.role.pet()) {
            resetExtraDescriptionTranslation();
        }
    }

    /** 변환이 필요한 추가 특징이 있는지 여부다. */
    public boolean needsExtraDescriptionTranslation() {
        return extraDescriptionStatus == ExtraDescriptionStatus.PENDING;
    }

    /**
     * 추가 특징의 변환 결과를 저장한다. 변환 중 원문이 바뀌었을 수 있으므로 변환에 쓴 원문이 현재 원문과
     * 같을 때만 저장한다. 저장했으면 true를 반환한다.
     */
    public boolean applyExtraDescriptionTranslation(String sourceText, ExtraDescriptionTranslation translation) {
        if (extraDescription == null || !extraDescription.equals(sourceText)) {
            return false;
        }
        Objects.requireNonNull(translation, "추가 특징 변환 결과는 필수입니다.");
        this.extraDescriptionStatus = translation.applied()
                ? ExtraDescriptionStatus.APPLIED
                : ExtraDescriptionStatus.REJECTED;
        this.extraDescriptionEn = translation.english();
        this.extraDescriptionNote = translation.note();
        return true;
    }

    private void resetExtraDescriptionTranslation() {
        this.extraDescriptionEn = null;
        this.extraDescriptionNote = null;
        this.extraDescriptionStatus = extraDescription == null
                ? ExtraDescriptionStatus.NONE
                : ExtraDescriptionStatus.PENDING;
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
            CharacterAppearance appearance,
            String extraDescription
    ) {
        if (role == null) {
            throw new InvalidCharacterException("role", "캐릭터 관계는 필수입니다.");
        }
        if (appearance == null) {
            throw new InvalidCharacterException("appearance", "캐릭터 외형은 필수입니다.");
        }
        appearance.validateFor(role);
        String normalizedName = normalizeName(name, "name", "캐릭터 이름");
        this.role = role;
        this.name = normalizedName;
        this.aliases = normalizeAliases(aliases, normalizedName);
        this.appearance = appearance;
        this.extraDescription = normalizeExtraDescription(extraDescription);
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

    private static String normalizeExtraDescription(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return null;
        }
        String normalized = Normalizer.normalize(rawText.strip(), Normalizer.Form.NFC);
        if (normalized.codePointCount(0, normalized.length()) > MAX_EXTRA_DESCRIPTION_LENGTH) {
            throw new InvalidCharacterException("extraDescription",
                    "추가 특징은 %d자 이하여야 합니다.".formatted(MAX_EXTRA_DESCRIPTION_LENGTH));
        }
        if (normalized.chars().anyMatch(Character::isISOControl)) {
            throw new InvalidCharacterException("extraDescription", "추가 특징은 한 줄이어야 합니다.");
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

    public CharacterAppearance getAppearance() {
        return appearance;
    }

    public String getExtraDescription() {
        return extraDescription;
    }

    public String getExtraDescriptionEn() {
        return extraDescriptionEn;
    }

    public ExtraDescriptionStatus getExtraDescriptionStatus() {
        return extraDescriptionStatus;
    }

    public String getExtraDescriptionNote() {
        return extraDescriptionNote;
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
