-- 주인이 옮긴 처음 조각(기본 풍경)의 자리. 조각 열쇠 → {x, z, yaw}이고 옮긴 적 없는 조각은 담지 않는다.
-- 상수 기본값이라 기존 행을 다시 쓰지 않는다. 기존 행 전체를 읽는 제약 검증은 V59로 분리한다.
ALTER TABLE santa_villages
    ADD COLUMN scenery JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD CONSTRAINT ck_santa_villages_scenery_object CHECK (jsonb_typeof(scenery) = 'object') NOT VALID;
