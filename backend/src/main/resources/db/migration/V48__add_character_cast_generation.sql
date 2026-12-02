-- 개인 맞춤 캐릭터를 일기 생성에 연결한다.

-- 등장인물 구조 응답용 프롬프트. 두 값이 모두 있는 프롬프트 버전만 등록 캐릭터를 사용한다.
-- SQL로 직접 넣는 값은 엔티티 검증을 거치지 않으므로 공백뿐인 프롬프트도 DB에서 막는다.
-- 한쪽만 NULL이면 비교 결과가 NULL이 되어 CHECK를 통과하므로 NOT NULL을 함께 검사한다.
ALTER TABLE generation_prompts
    ADD COLUMN cast_storyboard_prompt_text TEXT,
    ADD COLUMN cast_image_style_prompt_text TEXT,
    ADD CONSTRAINT ck_generation_prompts_cast_pair CHECK (
        (cast_storyboard_prompt_text IS NULL AND cast_image_style_prompt_text IS NULL)
        OR (
            cast_storyboard_prompt_text IS NOT NULL
            AND cast_image_style_prompt_text IS NOT NULL
            AND btrim(cast_storyboard_prompt_text, E' \t\r\n') <> ''
            AND btrim(cast_image_style_prompt_text, E' \t\r\n') <> ''
        )
    );

-- 접수 시점에 고른 등록 캐릭터 후보의 스냅샷. 실행과 재시도는 프로필을 다시 읽지 않고 이 값을 사용한다.
-- 방금 추가한 열이라 기존 행은 모두 NULL이다. NOT VALID로 기존 행 전체 검사를 건너뛰고 새로 쓰는 값만 검사한다.
ALTER TABLE diary_generations
    ADD COLUMN cast_snapshot JSONB,
    ADD CONSTRAINT ck_diary_generations_cast_snapshot_array CHECK (
        cast_snapshot IS NULL OR jsonb_typeof(cast_snapshot) = 'array'
    ) NOT VALID;
