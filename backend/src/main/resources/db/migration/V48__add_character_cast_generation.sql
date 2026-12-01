-- 개인 맞춤 캐릭터를 일기 생성에 연결한다.

-- 등장인물 구조 응답용 프롬프트. 두 값이 모두 있는 프롬프트 버전만 등록 캐릭터를 사용한다.
ALTER TABLE generation_prompts
    ADD COLUMN cast_storyboard_prompt_text TEXT,
    ADD COLUMN cast_image_style_prompt_text TEXT,
    ADD CONSTRAINT ck_generation_prompts_cast_pair CHECK (
        (cast_storyboard_prompt_text IS NULL) = (cast_image_style_prompt_text IS NULL)
    );

-- 접수 시점에 고른 등록 캐릭터 후보의 스냅샷. 실행과 재시도는 프로필을 다시 읽지 않고 이 값을 사용한다.
ALTER TABLE diary_generations
    ADD COLUMN cast_snapshot JSONB,
    ADD CONSTRAINT ck_diary_generations_cast_snapshot_array CHECK (
        cast_snapshot IS NULL OR jsonb_typeof(cast_snapshot) = 'array'
    );

-- 추가 특징의 영어 변환 상태와 사용자 안내 문구
ALTER TABLE user_characters
    ADD COLUMN extra_description_status VARCHAR(20) NOT NULL DEFAULT 'NONE',
    ADD COLUMN extra_description_note VARCHAR(200),
    ADD CONSTRAINT ck_user_characters_extra_description_status CHECK (
        extra_description_status IN ('NONE', 'PENDING', 'APPLIED', 'REJECTED')
    );
