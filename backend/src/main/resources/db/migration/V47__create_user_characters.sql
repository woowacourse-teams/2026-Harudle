-- 개인 맞춤 캐릭터: 회원이 등록한 주인공과 자주 나오는 인물, 반려동물의 외형
-- appearance_text는 사용자가 쓴 한국어 외형 설명이다. 이미지 프롬프트에는 저장 시 영어로 나눠 바꾼
-- prompt_appearance, prompt_hair, prompt_outfit만 쓰고 원문은 넣지 않는다.
CREATE TABLE user_characters (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    role VARCHAR(20) NOT NULL,
    name VARCHAR(20) NOT NULL,
    aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
    appearance_text VARCHAR(150),
    appearance_status VARCHAR(20) NOT NULL DEFAULT 'NONE',
    appearance_note VARCHAR(200),
    prompt_appearance VARCHAR(200),
    prompt_hair VARCHAR(150),
    prompt_outfit VARCHAR(200),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_user_characters PRIMARY KEY (id),
    CONSTRAINT fk_user_characters_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_user_characters_role CHECK (
        role IN ('PROTAGONIST', 'FRIEND', 'FAMILY', 'PARTNER', 'COWORKER', 'PET', 'OTHER')
    ),
    CONSTRAINT ck_user_characters_aliases_array CHECK (jsonb_typeof(aliases) = 'array'),
    CONSTRAINT ck_user_characters_appearance_status CHECK (
        appearance_status IN ('NONE', 'PENDING', 'APPLIED', 'REJECTED')
    ),
    CONSTRAINT ck_user_characters_pet_appearance CHECK (role <> 'PET' OR appearance_text IS NOT NULL),
    CONSTRAINT uq_user_characters_name UNIQUE (user_id, name)
);

CREATE UNIQUE INDEX uq_user_characters_protagonist
    ON user_characters (user_id)
    WHERE role = 'PROTAGONIST';
