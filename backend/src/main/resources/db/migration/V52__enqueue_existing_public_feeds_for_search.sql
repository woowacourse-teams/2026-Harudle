-- 그림 검색: 이미 공개된 피드를 검색 색인 할 일로 넣는다.
-- 이 마이그레이션은 할 일 줄만 넣는다. VLM 설명과 임베딩은 앱이 켜진 뒤 검색 색인 워커가 하나씩 만든다.
-- 공개 기준은 피드 목록(FeedListRepository.SELECT_ACTIVE)과 같다. 차단은 보는 사람마다 달라 여기서 거르지 않고 검색할 때 거른다.
-- 부하 테스트 계정(%.loadtest.invalid)의 피드는 넣지 않는다. 외부 AI 호출 비용이 드는 작업이라 시험 데이터는 색인하지 않는다.
INSERT INTO feed_search_outbox (id, feed_id, action)
SELECT gen_random_uuid(), f.id, 'INDEX'
FROM feeds f
JOIN diaries d ON d.id = f.diary_id
JOIN diary_generations g ON g.diary_id = d.id
JOIN users u ON u.id = d.user_id
WHERE f.deleted_at IS NULL
  AND d.deleted_at IS NULL
  AND u.deleted_at IS NULL
  AND g.status = 'SUCCEEDED'
  AND (u.primary_email IS NULL OR u.primary_email NOT LIKE '%.loadtest.invalid')
  AND NOT EXISTS (
      SELECT 1
      FROM feeds hf
      JOIN moderation_states m
        ON m.target_type = 'FEED' AND m.target_id = hf.id AND m.restricted = true
      WHERE hf.diary_id = d.id
  );
