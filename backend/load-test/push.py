"""dev 푸시 부하 테스트의 추가 기기 토큰과 발송 결과 SQL을 만든다."""
import hashlib
import hmac
import json

from prepare import database_guard, quote, reset_guard

PUSH_MEMBERS = 1200
DEVICES_PER_MEMBER = 2
MAX_DEVICES = PUSH_MEMBERS * DEVICES_PER_MEMBER
# k6의 push 모드가 이 순서대로 피드를 게시한다. 게시 일기는 각 회원의 지난달 첫 일기다.
BURST_AUTHORS = (0, 1, 2)
DELIVERY_TARGET_SECONDS = 60


def require_push_fixture(fixture):
    if (fixture.get('version') != 3 or not fixture.get('runName') or 'baselineId' not in fixture
            or len(fixture['members']) != PUSH_MEMBERS):
        raise ValueError(f'Push tests require a prepared run of {PUSH_MEMBERS} reusable members')


def device_token(fixture, member_index):
    """두 번째 기기의 refresh token이다. 로컬 k6도 같은 값을 계산한다."""
    message = f'push-device-{fixture["runId"]}-{member_index}'.encode()
    return hmac.new(fixture['cleanupKey'].encode(), message, hashlib.sha256).hexdigest()


def push_tokens_sql(fixture):
    require_push_fixture(fixture)
    statements = [database_guard(), reset_guard_without_cleanup(fixture)]
    for index, member in enumerate(fixture['members']):
        token = hashlib.sha256(device_token(fixture, index).encode()).hexdigest()
        # 응답을 잃은 재실행에서도 같은 토큰을 다시 넣지 않는다.
        statements.append(
            "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) "
            f"SELECT {quote(member['id'])}, '{token}', CURRENT_TIMESTAMP + INTERVAL '1 day' "
            f"WHERE NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash = '{token}');")
    return '\n'.join(statements) + '\nCOMMIT;'


def reset_guard_without_cleanup(fixture):
    # reset_guard의 회원 검사만 쓴다. 뒤따르는 세션과 토큰 삭제는 k6 시작 전 준비를 지우므로 제외한다.
    guard = reset_guard(fixture)
    return guard[:guard.index('END $$;') + len('END $$;')]


def burst_diary_ids(fixture):
    return [fixture['members'][index]['diaryId'] for index in BURST_AUTHORS]


def push_report_sql(fixture):
    require_push_fixture(fixture)
    diaries = ', '.join(quote(value) for value in burst_diary_ids(fixture))
    authors = ', '.join(quote(fixture['members'][index]['id']) for index in BURST_AUTHORS)
    return database_guard() + f"""
SET TRANSACTION READ ONLY;
WITH events AS (
    SELECT f.id, f.published_at FROM feeds f JOIN diaries d ON d.id = f.diary_id
    WHERE f.diary_id IN ({diaries}) AND d.user_id IN ({authors})
), jobs AS (
    SELECT e.id AS feed_id, e.published_at, o.status, o.attempt_count, o.last_error_code,
           EXTRACT(EPOCH FROM o.sent_at - e.published_at) AS seconds
    FROM events e JOIN notification_outbox o ON o.feed_id = e.id AND o.event_type = 'FEED_PUBLISHED'
)
SELECT COALESCE(jsonb_agg(report ORDER BY report->>'publishedAt'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
        'feedId', e.id, 'publishedAt', e.published_at,
        'jobs', COUNT(j.status),
        'sent', COUNT(*) FILTER (WHERE j.status = 'SENT'),
        'pending', COUNT(*) FILTER (WHERE j.status = 'PENDING'),
        'processing', COUNT(*) FILTER (WHERE j.status = 'PROCESSING'),
        'failed', COUNT(*) FILTER (WHERE j.status = 'FAILED'),
        'cancelled', COUNT(*) FILTER (WHERE j.status = 'CANCELLED'),
        'retried', COUNT(*) FILTER (WHERE j.attempt_count > 1),
        'sentWithinTarget', COUNT(*) FILTER (WHERE j.seconds <= {DELIVERY_TARGET_SECONDS}),
        'p50Seconds', ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY j.seconds)::numeric, 3),
        'p95Seconds', ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY j.seconds)::numeric, 3),
        'lastSentSeconds', ROUND(MAX(j.seconds)::numeric, 3),
        'errorCodes', COALESCE((SELECT jsonb_object_agg(code, total) FROM (
            SELECT last_error_code AS code, COUNT(*) AS total FROM jobs
            WHERE feed_id = e.id AND last_error_code IS NOT NULL GROUP BY last_error_code) errors), '{{}}'::jsonb)
    ) AS report
    FROM events e LEFT JOIN jobs j ON j.feed_id = e.id
    GROUP BY e.id, e.published_at
) reports;
ROLLBACK;
"""


def summarize(report):
    lines = []
    for number, event in enumerate(report, 1):
        unfinished = event['pending'] + event['processing']
        passed = event['jobs'] > 0 and event['sentWithinTarget'] == event['jobs']
        lines.append(
            f"burst {number}: jobs={event['jobs']}, sent={event['sent']}, unfinished={unfinished}, "
            f"failed={event['failed']}, retried={event['retried']}, p50={event['p50Seconds']}s, "
            f"p95={event['p95Seconds']}s, last={event['lastSentSeconds']}s, "
            f"within{DELIVERY_TARGET_SECONDS}s={'yes' if passed else 'no'}")
    return '\n'.join(lines) if lines else 'No burst feed was published in this run.'


def load_report(output):
    report = json.loads(output)
    if not isinstance(report, list):
        raise ValueError('The push report returned an invalid result')
    return report
