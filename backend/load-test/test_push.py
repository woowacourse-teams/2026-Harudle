import unittest

import prepare
import push


class PushLoadTestTest(unittest.TestCase):
    def setUp(self):
        self.fixture, _, _ = prepare.build_fixture('https://dev.harudle.com', 1, member_count=1200)
        self.fixture.update(version=3, runName='push1', memberSetId=self.fixture['runId'],
                            memberSetName='members1200', baselineId=self.fixture['runId'])

    def test_second_device_token_matches_the_k6_value(self):
        # test_members.mjs checks the same value from k6's HMAC call.
        fixture = {'runId': 'run-1', 'cleanupKey': 'ab' * 32}
        self.assertEqual(push.device_token(fixture, 7),
                         '9e3ef2cf026d5eab6e31acea7c399c11fb505aec3ef6c7095629a468f195a0a5')
        self.assertNotEqual(push.device_token(fixture, 7), push.device_token(fixture, 8))

    def test_push_tokens_check_members_without_deleting_prepared_sessions(self):
        sql = push.push_tokens_sql(self.fixture)
        self.assertIn('The reusable test members changed', sql)
        self.assertNotIn('DELETE FROM', sql)
        self.assertEqual(sql.count('INSERT INTO refresh_tokens'), 1200)
        self.assertTrue(sql.endswith('COMMIT;'))

    def test_push_commands_require_a_1200_member_run(self):
        for change in [{'version': 2}, {'runName': None}, {'members': self.fixture['members'][:200]}]:
            with self.subTest(change=list(change)), self.assertRaises(ValueError):
                push.push_report_sql({**self.fixture, **change})

    def test_report_is_read_only(self):
        sql = push.push_report_sql(self.fixture)
        self.assertIn('SET TRANSACTION READ ONLY;', sql)
        self.assertTrue(sql.rstrip().endswith('ROLLBACK;'))
        for diary in push.burst_diary_ids(self.fixture):
            self.assertIn(diary, sql)

    def test_summary_marks_bursts_that_missed_the_target(self):
        event = {'jobs': 3, 'sent': 3, 'pending': 0, 'processing': 0, 'failed': 0, 'retried': 0,
                 'sentWithinTarget': 3, 'p50Seconds': 1.2, 'p95Seconds': 2.0, 'lastSentSeconds': 2.1}
        late = {**event, 'sentWithinTarget': 2, 'lastSentSeconds': 61.0}
        self.assertTrue(push.summarize([event, late]).splitlines()[0].endswith('within60s=yes'))
        self.assertIn('burst 2', push.summarize([event, late]))
        self.assertTrue(push.summarize([event, late]).endswith('within60s=no'))
        self.assertEqual(push.summarize([]), 'No burst feed was published in this run.')

    def test_summary_checks_comment_recipients_and_one_like_digest(self):
        delivery = {'jobs': 3, 'sent': 3, 'pending': 0, 'processing': 0, 'failed': 0, 'retried': 0,
                    'p50Seconds': 1.0, 'p95Seconds': 2.0, 'lastSentSeconds': 2.0}
        event = {**delivery, 'sentWithinTarget': 3,
                 'comments': {**delivery, 'comments': 2, 'expectedJobs': 3, 'mismatchedComments': 0},
                 'likes': {**delivery, 'jobs': 1, 'likes': 5, 'digests': 1, 'openDigests': 0, 'digestLikes': 5,
                           'expectedJobs': 1}}
        lines = push.summarize([event]).splitlines()
        self.assertTrue(lines[1].endswith('recipients=ok'))
        self.assertTrue(lines[2].endswith('digest=ok'))
        missed = {**event, 'comments': {**event['comments'], 'mismatchedComments': 1},
                  'likes': {**event['likes'], 'digests': 2}}
        lines = push.summarize([missed]).splitlines()
        self.assertTrue(lines[1].endswith('recipients=mismatch'))
        self.assertTrue(lines[2].endswith('digest=mismatch'))

    def test_report_measures_each_notification_type(self):
        sql = push.push_report_sql(self.fixture)
        for event_type in ['FEED_PUBLISHED', 'COMMENT_CREATED', 'LIKE_DIGEST']:
            self.assertIn(f"j.event_type = '{event_type}'", sql)


if __name__ == '__main__':
    unittest.main()
