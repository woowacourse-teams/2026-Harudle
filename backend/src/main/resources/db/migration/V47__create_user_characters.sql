-- 개인 맞춤 캐릭터: 회원이 등록한 주인공과 자주 나오는 인물의 외형
-- appearance는 서버 표현 사전의 선택지 코드만 저장하고, 이미지 프롬프트 문장은 생성 시점에 사전으로 만든다.
-- extra_description은 사용자가 입력한 한국어 추가 특징이며, extra_description_en은 저장 시 변환한 영어 문장이다.
CREATE TABLE user_characters (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    role VARCHAR(20) NOT NULL,
    name VARCHAR(20) NOT NULL,
    aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
    appearance JSONB NOT NULL,
    extra_description VARCHAR(50),
    extra_description_en VARCHAR(300),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_user_characters PRIMARY KEY (id),
    CONSTRAINT fk_user_characters_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_user_characters_role CHECK (
        role IN ('PROTAGONIST', 'FRIEND', 'FAMILY', 'PARTNER', 'COWORKER', 'PET', 'OTHER')
    ),
    CONSTRAINT ck_user_characters_aliases_array CHECK (jsonb_typeof(aliases) = 'array'),
    CONSTRAINT ck_user_characters_appearance_object CHECK (jsonb_typeof(appearance) = 'object'),
    CONSTRAINT uq_user_characters_name UNIQUE (user_id, name)
);

CREATE UNIQUE INDEX uq_user_characters_protagonist
    ON user_characters (user_id)
    WHERE role = 'PROTAGONIST';
