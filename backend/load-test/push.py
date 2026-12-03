"""dev 푸시 부하 테스트의 추가 기기 토큰과 발송 결과 SQL을 만든다."""
import hashlib
import hmac
import json

from prepare import database_guard, quote, reset_check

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
    # reset_guard의 세션과 토큰 삭제는 k6 시작 전 준비를 지우므로 회원 검사만 쓴다.
    statements = [database_guard(), reset_check(fixture)]
    for index, member in enumerate(fixture['members']):
        token = hashlib.sha256(device_token(fixture, index).encode()).hexdigest()
        # 응답을 잃은 재실행에서도 같은 토큰을 다시 넣지 않는다.
        statements.append(
            "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) "
            f"SELECT {quote(member['id'])}, '{token}', CURRENT_TIMESTAMP + INTERVAL '1 day' "
            f"WHERE NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash = '{token}');")
    return '\n'.join(statements) + '\nCOMMIT;'


def burst_diary_ids(fixture):
    return [fixture['members'][index]['diaryId'] for index in BURST_AUTHORS]


def _delivery(event_type, target=None):
    """한 피드의 한 알림 종류 발송 결과다. seconds는 jobs CTE가 종류별 기준 시각으로 계산한다."""
    within = f"'sentWithinTarget', COUNT(*) FILTER (WHERE j.seconds <= {target}), " if target else ''
    return f"""(SELECT jsonb_build_object(
        'jobs', COUNT(*),
        'sent', COUNT(*) FILTER (WHERE j.status = 'SENT'),
        'pending', COUNT(*) FILTER (WHERE j.status = 'PENDING'),
        'processing', COUNT(*) FILTER (WHERE j.status = 'PROCESSING'),
        'failed', COUNT(*) FILTER (WHERE j.status = 'FAILED'),
        'cancelled', COUNT(*) FILTER (WHERE j.status = 'CANCELLED'),
        'retried', COUNT(*) FILTER (WHERE j.attempt_count > 1), {within}
        'p50Seconds', ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY j.seconds)::numeric, 3),
        'p95Seconds', ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY j.seconds)::numeric, 3),
        'lastSentSeconds', ROUND(MAX(j.seconds)::numeric, 3),
        'errorCodes', COALESCE((SELECT jsonb_object_agg(code, total) FROM (
            SELECT x.last_error_code AS code, COUNT(*) AS total FROM jobs x
            WHERE x.feed_id = e.id AND x.event_type = '{event_type}' AND x.last_error_code IS NOT NULL
            GROUP BY x.last_error_code) errors), '{{}}'::jsonb))
    FROM jobs j WHERE j.feed_id = e.id AND j.event_type = '{event_type}')"""


def push_report_sql(fixture):
    require_push_fixture(fixture)
    diaries = ', '.join(quote(value) for value in burst_diary_ids(fixture))
    authors = ', '.join(quote(fixture['members'][index]['id']) for index in BURST_AUTHORS)
    # 새 피드는 게시 시각부터, 댓글은 작성 시각부터, 좋아요 묶음은 묶음이 닫힌 시각부터 발송까지 걸린 시간이다.
    # 기대 작업 수는 시험 데이터 기준이다. 각 댓글은 피드 작성자와 앞선 댓글 작성자의 기기로,
    # 좋아요 묶음은 피드 작성자의 기기로 간다. 시험 회원은 차단 관계가 없고 기기 세션이 모두 유효하다.
    return database_guard() + f"""
SET TRANSACTION READ ONLY;
WITH events AS (
    SELECT f.id, f.published_at, d.user_id AS author_id FROM feeds f JOIN diaries d ON d.id = f.diary_id
    WHERE f.diary_id IN ({diaries}) AND d.user_id IN ({authors})
), comment_events AS (
    SELECT c.id, c.feed_id, (
        SELECT COUNT(*) FROM push_registrations r
        WHERE r.revoked_at IS NULL AND r.user_id <> c.author_id AND (r.user_id = e.author_id OR r.user_id IN (
            SELECT p.author_id FROM comments p
            WHERE p.feed_id = c.feed_id AND p.deleted_at IS NULL AND p.created_at < c.created_at))
    ) AS expected
    FROM comments c JOIN events e ON e.id = c.feed_id
), digests AS (
    SELECT g.id, g.feed_id, g.status, g.like_count, (
        SELECT COUNT(*) FROM push_registrations r WHERE r.revoked_at IS NULL AND r.user_id = g.recipient_user_id
    ) AS expected
    FROM like_push_digests g JOIN events e ON e.id = g.feed_id
), jobs AS (
    SELECT o.feed_id, o.event_type, o.event_id, o.status, o.attempt_count, o.last_error_code,
           EXTRACT(EPOCH FROM o.sent_at - CASE WHEN o.event_type = 'FEED_PUBLISHED' THEN e.published_at
               ELSE o.available_at END) AS seconds
    FROM events e JOIN notification_outbox o ON o.feed_id = e.id
)
SELECT COALESCE(jsonb_agg(report ORDER BY report->>'publishedAt'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('feedId', e.id, 'publishedAt', e.published_at)
        || {_delivery('FEED_PUBLISHED', DELIVERY_TARGET_SECONDS)}
        || jsonb_build_object(
            'comments', jsonb_build_object(
                'comments', (SELECT COUNT(*) FROM comment_events c WHERE c.feed_id = e.id),
                'expectedJobs', (SELECT COALESCE(SUM(c.expected), 0) FROM comment_events c WHERE c.feed_id = e.id),
                'mismatchedComments', (SELECT COUNT(*) FROM comment_events c WHERE c.feed_id = e.id
                    AND c.expected <> (SELECT COUNT(*) FROM jobs j
                        WHERE j.event_id = c.id AND j.event_type = 'COMMENT_CREATED'))
            ) || {_delivery('COMMENT_CREATED')},
            'likes', jsonb_build_object(
                'likes', (SELECT COUNT(*) FROM feed_likes l WHERE l.feed_id = e.id),
                'digests', (SELECT COUNT(*) FROM digests g WHERE g.feed_id = e.id),
                'openDigests', (SELECT COUNT(*) FROM digests g WHERE g.feed_id = e.id AND g.status = 'OPEN'),
                'digestLikes', (SELECT COALESCE(SUM(g.like_count), 0) FROM digests g WHERE g.feed_id = e.id),
                'expectedJobs', (SELECT COALESCE(SUM(g.expected), 0) FROM digests g WHERE g.feed_id = e.id)
            ) || {_delivery('LIKE_DIGEST')}
        ) AS report
    FROM events e
) reports;
ROLLBACK;
"""


def _unfinished(result):
    return result['pending'] + result['processing']


def summarize(report):
    lines = []
    for number, event in enumerate(report, 1):
        passed = event['jobs'] > 0 and event['sentWithinTarget'] == event['jobs']
        lines.append(
            f"burst {number}: jobs={event['jobs']}, sent={event['sent']}, unfinished={_unfinished(event)}, "
            f"failed={event['failed']}, retried={event['retried']}, p50={event['p50Seconds']}s, "
            f"p95={event['p95Seconds']}s, last={event['lastSentSeconds']}s, "
            f"within{DELIVERY_TARGET_SECONDS}s={'yes' if passed else 'no'}")
        comments = event.get('comments')
        if comments is not None:
            matched = comments['jobs'] == comments['expectedJobs'] and comments['mismatchedComments'] == 0
            lines.append(
                f"  comments: comments={comments['comments']}, jobs={comments['jobs']}, "
                f"expected={comments['expectedJobs']}, sent={comments['sent']}, "
                f"unfinished={_unfinished(comments)}, failed={comments['failed']}, "
                f"p95={comments['p95Seconds']}s, last={comments['lastSentSeconds']}s, "
                f"recipients={'ok' if matched else 'mismatch'}")
        likes = event.get('likes')
        if likes is not None:
            # 묶음 하나가 시험 중 누른 좋아요를 모두 세어 작성자 기기마다 한 번씩 보내야 한다.
            matched = (likes['digests'] == 1 and likes['digestLikes'] == likes['likes']
                       and likes['jobs'] == likes['expectedJobs'])
            lines.append(
                f"  likes: likes={likes['likes']}, digests={likes['digests']}, open={likes['openDigests']}, "
                f"counted={likes['digestLikes']}, jobs={likes['jobs']}, expected={likes['expectedJobs']}, "
                f"sent={likes['sent']}, unfinished={_unfinished(likes)}, failed={likes['failed']}, "
                f"last={likes['lastSentSeconds']}s, digest={'ok' if matched else 'mismatch'}")
    return '\n'.join(lines) if lines else 'No burst feed was published in this run.'


def load_report(output):
    report = json.loads(output)
    if not isinstance(report, list):
        raise ValueError('The push report returned an invalid result')
    return report
