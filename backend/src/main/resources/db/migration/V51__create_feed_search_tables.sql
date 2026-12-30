-- 그림 검색: 피드별 VLM 설명과 임베딩, 색인할 일 목록

-- 피드 하나에 한 줄. 검색은 서버 안의 Lucene이 하고, 이 표는 서버를 다시 켤 때 색인을 다시 만드는 재료다.
CREATE TABLE feed_search_documents (
    feed_id UUID NOT NULL,
    vlm JSONB NOT NULL,
    vlm_model VARCHAR(50) NOT NULL,
    vlm_prompt_hash VARCHAR(20) NOT NULL,
    embedding REAL[] NOT NULL,
    embedding_model VARCHAR(50) NOT NULL,
    embedding_text_version VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_feed_search_documents PRIMARY KEY (feed_id),
    CONSTRAINT ck_feed_search_documents_vlm_object CHECK (jsonb_typeof(vlm) = 'object'),
    CONSTRAINT ck_feed_search_documents_embedding_dimensions
        CHECK (array_ndims(embedding) = 1 AND array_length(embedding, 1) > 0),
    CONSTRAINT fk_feed_search_documents_feed
        FOREIGN KEY (feed_id) REFERENCES feeds (id) ON DELETE CASCADE
);

-- 피드 게시(INDEX)와 삭제(DELETE) 때 같은 트랜잭션에서 한 줄을 적고, 검색 색인 워커가 꺼내 처리한다.
-- 같은 피드의 일이 여러 개 쌓여도 워커가 처리할 때 피드의 현재 공개 상태를 다시 확인한다.
CREATE TABLE feed_search_outbox (
    id UUID NOT NULL,
    feed_id UUID NOT NULL,
    action VARCHAR(10) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    locked_until TIMESTAMPTZ,
    lock_token UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_error_code VARCHAR(100),

    CONSTRAINT pk_feed_search_outbox PRIMARY KEY (id),
    CONSTRAINT ck_feed_search_outbox_action CHECK (action IN ('INDEX', 'DELETE')),
    CONSTRAINT ck_feed_search_outbox_status CHECK (status IN ('PENDING', 'PROCESSING', 'DONE', 'FAILED')),
    CONSTRAINT ck_feed_search_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT ck_feed_search_outbox_lock_fields
        CHECK (
            (status = 'PROCESSING' AND lock_token IS NOT NULL AND locked_until IS NOT NULL)
            OR (status <> 'PROCESSING' AND lock_token IS NULL AND locked_until IS NULL)
        ),
    CONSTRAINT fk_feed_search_outbox_feed
        FOREIGN KEY (feed_id) REFERENCES feeds (id) ON DELETE CASCADE
);

CREATE INDEX idx_feed_search_outbox_pick ON feed_search_outbox (status, available_at);
CREATE INDEX idx_feed_search_outbox_feed ON feed_search_outbox (feed_id);
