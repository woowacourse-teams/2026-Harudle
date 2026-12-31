-- 2026 크리스마스 산타마을 이벤트. 이벤트가 끝나면 두 테이블을 지우는 마이그레이션으로 정리한다.
-- 친구가 쓴 이야기 원문은 저장하지 않는다. 원문은 암호화된 일기에만 있다.
CREATE TABLE santa_villages (
    id UUID NOT NULL,
    owner_user_id UUID NOT NULL,
    main_kind VARCHAR(20) NOT NULL,
    main_look JSONB NOT NULL,
    main_yaw DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT pk_santa_villages PRIMARY KEY (id),
    CONSTRAINT uq_santa_villages_owner UNIQUE (owner_user_id),
    CONSTRAINT fk_santa_villages_owner FOREIGN KEY (owner_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_santa_villages_main_kind CHECK (main_kind IN ('TREE', 'SNOWMAN', 'MAILBOX', 'TEDDY', 'SANTA')),
    CONSTRAINT ck_santa_villages_main_look_object CHECK (jsonb_typeof(main_look) = 'object'),
    CONSTRAINT ck_santa_villages_main_yaw CHECK (main_yaw BETWEEN -PI() AND PI())
);

CREATE TABLE santa_village_letters (
    id UUID NOT NULL,
    village_id UUID NOT NULL,
    sender_user_id UUID NOT NULL,
    sender_name VARCHAR(12) NOT NULL,
    generation_id UUID NOT NULL,
    diary_id UUID NOT NULL,
    piece_kind VARCHAR(20) NOT NULL,
    piece_look JSONB NOT NULL,
    piece_size VARCHAR(10) NOT NULL,
    x DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL,
    yaw DOUBLE PRECISION NOT NULL,
    seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT pk_santa_village_letters PRIMARY KEY (id),
    CONSTRAINT uq_santa_village_letters_generation UNIQUE (generation_id),
    CONSTRAINT fk_santa_village_letters_village FOREIGN KEY (village_id)
        REFERENCES santa_villages (id) ON DELETE CASCADE,
    CONSTRAINT fk_santa_village_letters_sender FOREIGN KEY (sender_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_santa_village_letters_diary FOREIGN KEY (diary_id) REFERENCES diaries (id) ON DELETE CASCADE,
    CONSTRAINT ck_santa_village_letters_piece_kind CHECK (piece_kind IN (
        'CABIN', 'COTTAGE', 'WORKSHOP', 'GINGERHOUSE', 'TREE', 'FIR', 'SNOWMAN', 'LAMP', 'GIFTS', 'REINDEER',
        'SANTA', 'SLEIGH', 'FENCE', 'SIGN', 'DRIFT', 'TEDDY', 'GINGERBREAD', 'HORSE', 'WELL', 'GLOBE', 'CAKE',
        'CHIMNEY', 'CANDYCANE', 'COCOA', 'CAT', 'DOG', 'PENGUIN', 'LOLLIPOP'
    )),
    CONSTRAINT ck_santa_village_letters_piece_look_object CHECK (jsonb_typeof(piece_look) = 'object'),
    CONSTRAINT ck_santa_village_letters_piece_size CHECK (piece_size IN ('SMALL', 'MEDIUM', 'LARGE')),
    CONSTRAINT ck_santa_village_letters_placement CHECK (
        x BETWEEN -36 AND 36 AND z BETWEEN -40 AND 16 AND yaw BETWEEN -PI() AND PI()
    )
);

CREATE INDEX idx_santa_village_letters_village_timeline
    ON santa_village_letters (village_id, created_at DESC, id DESC);
-- 회원 탈퇴와 일기 삭제의 외래 키 정리에 사용한다.
CREATE INDEX idx_santa_village_letters_sender ON santa_village_letters (sender_user_id);
CREATE INDEX idx_santa_village_letters_diary ON santa_village_letters (diary_id);
