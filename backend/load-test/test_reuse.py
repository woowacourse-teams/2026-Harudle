import contextlib
from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest.mock import Mock, patch
import uuid
from zoneinfo import ZoneInfo

import assets
import cleanup
import cleanup_stopped
import ec2
import prepare
import push
import transfer
from fixture_test_support import encrypted_test_rows


class ReusableMembersTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.group = self.root / 'members'
        self.settings = {'PGHOST': 'dev.example', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
        self.addCleanup(patch.stopall)
        patch('sys.stdout', new=io.StringIO()).start()
        self.upload = patch.object(ec2, 'upload').start()
        self.delete = patch.object(cleanup, 'delete_images').start()
        self.purge = patch.object(ec2, 'delete_images').start()
        ec2.prepare_run(self.group, self.settings, Mock())
        self.original = (self.group / 'members.json').read_bytes()
        self.accounts = assets.load_fixture(self.group)

    def sql(self, sql):
        if 'SELECT EXISTS (SELECT 1 FROM generation_prompts)' in sql:
            return 't'
        if 'SELECT jsonb_build_object(' in sql:
            return json.dumps({'feeds': [], 'comments': [], 'likes': []})
        if 'jsonb_agg' in sql:
            return '[]'
        return ''

    def reset(self, name):
        directory = self.root / name
        ec2.reset_run(directory, self.group, self.settings, self.sql, True, encrypted_test_rows)
        return directory

    def test_same_members_data_and_images_are_reused_with_new_idempotency_keys(self):
        first = assets.load_fixture(self.reset('smoke1'))
        second = assets.load_fixture(self.reset('peak1'))
        self.assertEqual(self.original, (self.group / 'members.json').read_bytes())
        for one, two, account in zip(first['members'], second['members'], self.accounts['members']):
            self.assertEqual(one['id'], account['id'])
            self.assertEqual(two['refreshToken'], account['refreshToken'])
            self.assertEqual(one['diaryId'], two['diaryId'])
            self.assertEqual(one['feedId'], two['feedId'])
            self.assertNotEqual(one['idempotencyKey'], two['idempotencyKey'])
        self.assertEqual(assets.seed_records(first), assets.seed_records(second))
        self.upload.assert_called_once()
        self.delete.assert_not_called()

    def test_large_set_reset_and_cleanup_scopes_all_members_and_run_keys(self):
        group = self.root / 'large-members'
        ec2.prepare_run(group, self.settings, Mock(), 1200)
        run = self.root / 'large-run'
        ec2.reset_run(run, group, self.settings, self.sql, True, encrypted_test_rows)
        fixture = assets.load_fixture(run)
        self.assertEqual(len(fixture['members']), 1200)
        self.assertEqual(len(prepare.diary_ids(fixture)), 2400)
        self.assertEqual(len(assets.seed_records(fixture)), 2400)
        keys = [member['idempotencyKey'] for member in fixture['members']]
        self.assertEqual(len(set(keys)), 1200)
        snapshot = cleanup.snapshot_sql(fixture)
        self.assertIn(keys[0], snapshot)
        self.assertIn(keys[-1], snapshot)
        state = cleanup.load_baseline_state(run, fixture)
        sql = cleanup.cleanup_sql(fixture, [], state)
        self.assertIn(fixture['members'][0]['id'], sql)
        self.assertIn(fixture['members'][-1]['id'], sql)
        self.assertIn('Generation is still processing or pending', sql)
        cleanup.cleanup(run, execute_sql=self.sql, client_stopped=True)
        self.assertTrue((run / '.cleaned').exists())

    def test_large_set_encrypted_transfer_preserves_run_identities(self):
        group = self.root / 'large-members'
        ec2.prepare_run(group, self.settings, Mock(), 1200)
        local = self.root / 'local' / 'large-members'
        transfer.create_key(local)
        encrypted = transfer.export_members(group, (local / 'recipient.pem').read_text())
        transfer.receive_members(local, encrypted.encode())
        remote_run = self.root / 'mixed-run'
        ec2.reset_run(remote_run, group, self.settings, self.sql, True, encrypted_test_rows)
        client, _, _ = prepare.write_fixture(local.parent / 'mixed-run', accounts=assets.load_fixture(local))
        self.assertEqual(client, assets.load_fixture(remote_run))

    def test_retrying_initial_registration_preserves_the_same_member_file(self):
        (self.group / '.ready').unlink()
        with self.assertRaises(subprocess.CalledProcessError):
            ec2.prepare_run(self.group, self.settings, Mock(side_effect=subprocess.CalledProcessError(1, 'psql')))
        self.assertFalse((self.group / '.ready').exists())
        ec2.prepare_run(self.group, self.settings, Mock())
        db = Mock()
        ec2.prepare_run(self.group, self.settings, db)
        db.assert_not_called()
        self.assertEqual(self.original, (self.group / 'members.json').read_bytes())

    def test_local_and_ec2_derive_identical_runtime_from_one_encrypted_transfer(self):
        local = self.root / 'local' / 'members'
        transfer.create_key(local)
        encrypted = transfer.export_members(self.group, (local / 'recipient.pem').read_text())
        transfer.receive_members(local, encrypted.encode())
        local_accounts = assets.load_fixture(local)
        for name in ['smoke1', 'peak1']:
            remote = assets.load_fixture(self.reset(name))
            client, _, _ = prepare.write_fixture(local.parent / name, accounts=local_accounts)
            self.assertEqual(remote, client)
        self.assertEqual(self.accounts, assets.load_fixture(local))

    def test_reset_refreshes_the_date_and_month_without_replacing_members(self):
        self.reset('smoke1')
        with patch.object(prepare, 'datetime') as clock:
            clock.now.return_value = datetime(2027, 1, 2, tzinfo=ZoneInfo('Asia/Seoul'))
            fixture = assets.load_fixture(self.reset('nextyear'))
        self.assertEqual(fixture['date'], '2027-01-02')
        self.assertEqual(fixture['previousMonth'], '2026-12-01')
        self.assertEqual(self.original, (self.group / 'members.json').read_bytes())
        self.assertEqual(self.upload.call_count, 2)
        self.purge.assert_called_once()

    def test_reset_restores_db_and_login_without_reuploading_baseline_images(self):
        self.reset('smoke1')
        steps = []

        def sql(sql):
            if 'DELETE FROM diaries' in sql:
                steps.append('db-cleanup')
                self.assertNotIn('DELETE FROM users', sql)
            if 'INSERT INTO refresh_tokens' in sql:
                steps.append('login')
                self.assertNotIn('INSERT INTO diaries', sql)
            return self.sql(sql)

        self.delete.side_effect = lambda *args: steps.append('s3-cleanup')
        self.upload.side_effect = lambda *args: steps.append('upload')
        ec2.reset_run(self.root / 'peak1', self.group, self.settings, sql, True, encrypted_test_rows)
        self.assertEqual(steps, ['db-cleanup', 'login'])
        self.upload.assert_called_once()
        self.delete.assert_not_called()

    def test_db_failure_keeps_plan_and_blocks_s3_and_next_run(self):
        directory = self.reset('smoke1')
        self.upload.reset_mock()

        def sql(sql):
            if 'DELETE FROM diaries' in sql:
                raise subprocess.CalledProcessError(1, 'psql')
            return self.sql(sql)

        with self.assertRaises(subprocess.CalledProcessError):
            ec2.reset_run(self.root / 'peak1', self.group, self.settings, sql, True, encrypted_test_rows)
        self.delete.assert_not_called()
        self.upload.assert_not_called()
        self.assertTrue((directory / 'cleanup.json').exists())
        self.assertFalse((self.root / 'peak1').exists())

    def test_s3_failure_blocks_reset_and_retry_preserves_generated_image(self):
        directory = self.reset('smoke1')
        generated = {'id': str(uuid.uuid4()), 'userId': self.accounts['members'][0]['id'], 'imageKey': None}
        self.delete.side_effect = RuntimeError('S3 unavailable')
        with self.assertRaises(RuntimeError):
            cleanup.cleanup(directory, execute_sql=Mock(side_effect=[json.dumps([generated]), '']), client_stopped=True)
        with self.assertRaises(RuntimeError):
            self.reset('peak1')
        self.assertFalse((directory / '.cleaned').exists())
        self.assertFalse((self.root / 'peak1').exists())
        self.delete.side_effect = None
        self.reset('peak1')
        self.assertIn(generated, self.delete.call_args.args[1])
        self.assertTrue((directory / '.cleaned').exists())

    def test_old_run_cleanup_cannot_delete_new_run_data(self):
        old = self.reset('smoke1')
        self.reset('peak1')
        self.delete.reset_mock()
        db = Mock()
        with self.assertRaises(ValueError):
            cleanup.cleanup(old, execute_sql=db, client_stopped=True)
        db.assert_not_called()
        self.delete.assert_not_called()

    def test_pool_cleanup_run_name_reuse_and_missing_stop_confirmation_are_rejected(self):
        first = self.reset('smoke1')
        with self.assertRaises(ValueError):
            cleanup.cleanup(self.group, execute_sql=Mock(), client_stopped=True)
        with self.assertRaises(ValueError):
            self.reset('smoke1')
        with self.assertRaises(ValueError):
            cleanup.cleanup(first, execute_sql=Mock())
        with self.assertRaises(ValueError):
            ec2.reset_run(self.root / 'peak1', self.group, self.settings, Mock(), False)

    def test_member_set_lock_prevents_parallel_reset_and_cleanup(self):
        first = self.reset('smoke1')
        with assets.run_lock(self.group):
            with self.assertRaises(ValueError):
                self.reset('peak1')
            with self.assertRaises(ValueError):
                cleanup.cleanup(first, execute_sql=Mock(), client_stopped=True)

    def test_failed_seed_can_be_cleaned_and_retried_with_new_run_name(self):
        with self.assertRaises(subprocess.CalledProcessError):
            ec2.reset_run(self.root / 'smoke1', self.group, self.settings,
                          Mock(side_effect=['t', '', subprocess.CalledProcessError(1, 'psql')]),
                          True, encrypted_test_rows)
        self.assertFalse((self.group / 'baseline' / '.ready').exists())
        self.reset('smoke2')
        self.purge.assert_called_once()
        self.assertTrue((self.root / 'smoke2' / '.ready').exists())

    def test_local_runner_keeps_members_and_refuses_a_repeated_run(self):
        scripts = self.root / 'client'
        scripts.mkdir()
        source = Path(__file__).parent
        for name in ['run.sh', 'prepare.py', 'assets.py']:
            shutil.copy(source / name, scripts / name)
        group = scripts / 'runs' / 'members'
        group.mkdir(parents=True)
        (group / 'members.json').write_bytes(self.original)
        fake_bin = self.root / 'bin'
        fake_bin.mkdir()
        docker = fake_bin / 'docker'
        docker.write_text('#!/bin/sh\nexit 0\n')
        docker.chmod(0o700)
        env = {**os.environ, 'PATH': str(fake_bin) + os.pathsep + os.environ['PATH']}
        for name in ['smoke1', 'peak1']:
            result = subprocess.run(['bash', str(scripts / 'run.sh'), 'smoke', name], env=env, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr.decode())
            self.assertTrue((scripts / 'runs' / name / '.started').exists())
        duplicate = subprocess.run(['bash', str(scripts / 'run.sh'), 'smoke', 'smoke1'], env=env, capture_output=True)
        self.assertNotEqual(duplicate.returncode, 0)
        self.assertEqual(self.original, (group / 'members.json').read_bytes())


@unittest.skipUnless(os.environ.get('LOAD_TEST_POSTGRES_TEST') == '1',
                     'Set LOAD_TEST_POSTGRES_TEST=1 to verify SQL in an isolated local PostgreSQL')
class ReusableMembersPostgresTest(unittest.TestCase):
    @classmethod
    def sql(cls, sql, database='harudle_dev'):
        return subprocess.run(['docker', 'exec', '-i', cls.container, 'psql', '-U', 'postgres',
                               '-d', database, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
                              input=sql, capture_output=True, text=True, check=True).stdout.strip()

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.container = 'harudle-reuse-test-' + uuid.uuid4().hex[:12]
        subprocess.run(['docker', 'run', '-d', '--rm', '--name', cls.container, '--network', 'none',
                        '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'POSTGRES_DB=harudle_dev',
                        'postgres:18-alpine'], check=True, capture_output=True)
        cls.addClassCleanup(lambda: subprocess.run(['docker', 'rm', '-f', cls.container],
                                                   capture_output=True, check=True))
        for attempt in range(60):
            try:
                cls.sql('SELECT 1;')
                break
            except subprocess.CalledProcessError:
                if attempt == 59:
                    raise
                time.sleep(0.25)
        migrations = Path(__file__).resolve().parents[1] / 'src/main/resources/db/migration'
        for path in sorted(migrations.glob('V*__*.sql'), key=lambda path: int(path.name.split('__')[0][1:])):
            configuration = path.with_name(path.name + '.conf')
            nontransactional = (configuration.is_file()
                                and 'executeInTransaction=false' in configuration.read_text().replace(' ', ''))
            sql = path.read_text()
            # Match Flyway: V25's ON COMMIT DROP temp table spans several statements;
            # V29's explicitly nontransactional concurrent index must stay outside a transaction.
            cls.sql(sql if nontransactional else 'BEGIN;\n' + sql + '\nCOMMIT;')
        cls.sql("INSERT INTO generation_prompts (storyboard_prompt_text, image_style_prompt_text, image_asset_object_key) "
                 "VALUES ('test', 'test', 'test');")

        cls.sql('CREATE DATABASE harudle_reuse_template TEMPLATE harudle_dev;', database='postgres')
        cls.sql('ALTER DATABASE harudle_reuse_template ALLOW_CONNECTIONS false;', database='postgres')

    def setUp(self):
        # unittest runs this class sequentially. Each method gets the original schema and data,
        # including sequences and functions, while the PostgreSQL process is shared for the class.
        self.sql('DROP DATABASE harudle_dev;', database='postgres')
        self.sql('CREATE DATABASE harudle_dev TEMPLATE harudle_reuse_template;', database='postgres')

    def add_generation(self, fixture, idempotency_key):
        diary, generation = str(uuid.uuid4()), str(uuid.uuid4())
        user = fixture['members'][0]['id']
        key = f'{prepare.PREFIX}/{generation}/{uuid.uuid4()}/image.png'
        self.sql(f"INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES "
                 f"('{diary}', '{user}', CURRENT_DATE, '이번 테스트 생성'); "
                 "INSERT INTO diary_generations (id, diary_id, prompt_id, idempotency_key, request_fingerprint, "
                 "status, storyboard, title, image_object_key, completed_at, usage_date) "
                 f"SELECT '{generation}', '{diary}', prompt_id, '{idempotency_key}', request_fingerprint, "
                 f"status, storyboard, title, '{key}', completed_at, usage_date FROM diary_generations LIMIT 1;")
        return {'id': generation, 'userId': user, 'imageKey': key}

    def stopped_run(self, root):
        group = root / 'members'
        settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
        ec2.prepare_run(group, settings, self.sql)
        with patch.object(ec2, 'upload'):
            ec2.reset_run(root / 'peak1', group, settings, self.sql, True, encrypted_test_rows)
        return assets.load_fixture(root / 'peak1')

    def push_run(self, root):
        group = root / 'members1200'
        settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
        ec2.prepare_run(group, settings, self.sql, 1200)
        with patch.object(ec2, 'upload'):
            ec2.reset_run(root / 'push1', group, settings, self.sql, True, encrypted_test_rows)
        return settings, assets.load_fixture(root / 'push1')

    def register_device(self, user_id, fid):
        session, registration = uuid.uuid4(), uuid.uuid4()
        self.sql(f"INSERT INTO auth_sessions (id, user_id) VALUES ('{session}', '{user_id}'); "
                 "INSERT INTO refresh_tokens (user_id, token_hash, expires_at, session_id) VALUES "
                 f"('{user_id}', '{uuid.uuid4().hex * 2}', CURRENT_TIMESTAMP + INTERVAL '1 day', '{session}'); "
                 "INSERT INTO push_registrations (id, user_id, device_id, recipient_value, session_id) VALUES "
                 f"('{registration}', '{user_id}', '{uuid.uuid4()}', '{fid}', '{session}');")
        return registration

    def push_job(self, feed, recipient, registration, status, event_type='FEED_PUBLISHED', event=None):
        sent = "'SENT', CURRENT_TIMESTAMP + INTERVAL '2 seconds', NULL, NULL" if status == 'SENT' else \
            "'PROCESSING', NULL, gen_random_uuid(), CURRENT_TIMESTAMP + INTERVAL '1 minute'" \
            if status == 'PROCESSING' else "'PENDING', NULL, NULL, NULL"
        self.sql("INSERT INTO notification_outbox (id, event_id, event_type, feed_id, recipient_user_id, "
                 "push_registration_id, status, sent_at, lock_token, locked_until) SELECT gen_random_uuid(), "
                 f"'{event or feed}', '{event_type}', '{feed}', '{recipient}', '{registration}', {sent};")

    def react(self, feed, fixture, devices, author_device):
        """5번과 6번 회원이 차례로 댓글을 달고 좋아요를 누른 결과를 저장한다."""
        author, first, second = (fixture['members'][index]['id'] for index in (0, 5, 6))
        comments = [uuid.uuid4(), uuid.uuid4()]
        for offset, (comment, user) in enumerate(zip(comments, (first, second))):
            self.sql(f"INSERT INTO comments (id, feed_id, author_id, content, created_at) VALUES ('{comment}', "
                     f"'{feed}', '{user}', '반응 {offset}', CURRENT_TIMESTAMP + INTERVAL '{offset} seconds'); "
                     f"INSERT INTO feed_likes (id, feed_id, user_id) VALUES (gen_random_uuid(), '{feed}', '{user}');")
        # 첫 댓글은 피드 작성자에게, 두 번째 댓글은 피드 작성자와 첫 댓글 작성자에게 간다.
        self.push_job(feed, author, author_device, 'SENT', 'COMMENT_CREATED', comments[0])
        self.push_job(feed, author, author_device, 'SENT', 'COMMENT_CREATED', comments[1])
        self.push_job(feed, first, devices[0], 'SENT', 'COMMENT_CREATED', comments[1])
        digest = uuid.uuid4()
        self.sql("INSERT INTO like_push_digests (id, recipient_user_id, feed_id, window_started_at, scheduled_at, "
                 f"status, like_count, latest_actor_user_id, closed_at) VALUES ('{digest}', '{author}', '{feed}', "
                 "CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 minute', 'SENT', 2, "
                 f"'{second}', CURRENT_TIMESTAMP + INTERVAL '1 minute');")
        self.push_job(feed, author, author_device, 'SENT', 'LIKE_DIGEST', digest)

    def test_push_run_reports_delivery_and_cleanup_removes_devices_and_burst_feeds(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()), \
                patch.object(cleanup, 'delete_images'):
            settings, fixture = self.push_run(Path(temporary))
            directory = Path(temporary) / 'push1'
            ids = ', '.join(f"'{member['id']}'" for member in fixture['members'])
            for _ in range(2):
                ec2.prepare_push_tokens(directory, settings, self.sql)
            self.assertEqual(self.sql(f'SELECT COUNT(*) FROM refresh_tokens WHERE user_id IN ({ids});'), '2400')
            second = hashlib.sha256(push.device_token(fixture, 7).encode()).hexdigest()
            self.assertEqual(self.sql(f"SELECT user_id FROM refresh_tokens WHERE token_hash = '{second}';"),
                             fixture['members'][7]['id'])

            outsider = str(uuid.uuid4())
            self.sql(f"INSERT INTO users (id, name) VALUES ('{outsider}', 'dev 사용자');")
            outsider_device = self.register_device(outsider, 'real-dev-device')
            devices = [self.register_device(fixture['members'][index]['id'], f'load-test-{index}')
                       for index in (5, 6)]
            feeds_before = self.sql('SELECT COUNT(*) FROM feeds;')
            feed = uuid.uuid4()
            self.sql(f"INSERT INTO feeds (id, diary_id, category_id, published_at) SELECT '{feed}', "
                     f"'{fixture['members'][0]['diaryId']}', id, CURRENT_TIMESTAMP FROM categories "
                     f"WHERE name = '{fixture['categoryName']}';")
            self.push_job(feed, fixture['members'][5]['id'], devices[0], 'SENT')
            self.push_job(feed, fixture['members'][6]['id'], devices[1], 'PROCESSING')
            self.push_job(feed, outsider, outsider_device, 'PENDING')
            self.react(feed, fixture, devices, self.register_device(fixture['members'][0]['id'], 'load-test-0'))

            ec2.report_push(directory, settings, self.sql)
            report = json.loads((directory / 'push-report.json').read_text())
            self.assertEqual(len(report), 1)
            self.assertEqual({key: report[0][key] for key in ['feedId', 'jobs', 'sent', 'pending', 'processing']},
                             {'feedId': str(feed), 'jobs': 3, 'sent': 1, 'pending': 1, 'processing': 1})
            self.assertEqual(report[0]['sentWithinTarget'], 1)
            self.assertIn('within60s=no', push.summarize(report))
            comments, likes = report[0]['comments'], report[0]['likes']
            self.assertEqual({key: comments[key] for key in ['comments', 'jobs', 'expectedJobs', 'mismatchedComments',
                                                              'sent']},
                             {'comments': 2, 'jobs': 3, 'expectedJobs': 3, 'mismatchedComments': 0, 'sent': 3})
            self.assertEqual({key: likes[key] for key in ['likes', 'digests', 'digestLikes', 'jobs', 'expectedJobs']},
                             {'likes': 2, 'digests': 1, 'digestLikes': 2, 'jobs': 1, 'expectedJobs': 1})
            self.assertIn('recipients=ok', push.summarize(report))
            self.assertIn('digest=ok', push.summarize(report))

            with self.assertRaises(subprocess.CalledProcessError) as refused:
                ec2.cleanup_run(directory, settings, self.sql, True)
            self.assertIn('Push delivery is still processing', refused.exception.stderr)
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM feeds WHERE id = '{feed}';"), '1')

            self.sql("UPDATE notification_outbox SET status = 'PENDING', lock_token = NULL, locked_until = NULL "
                     "WHERE status = 'PROCESSING';")
            ec2.cleanup_run(directory, settings, self.sql, True)
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM feeds WHERE id = '{feed}';"), '0')
            self.assertEqual(self.sql('SELECT COUNT(*) FROM feeds;'), str(int(feeds_before)))
            self.assertEqual(self.sql('SELECT COUNT(*) FROM notification_outbox;'), '0')
            self.assertEqual(self.sql('SELECT COUNT(*) FROM like_push_digests;'), '0')
            for table in ['comments', 'feed_likes']:
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM {table} WHERE feed_id = '{feed}';"), '0', table)
            for table in ['auth_sessions', 'refresh_tokens', 'push_registrations']:
                self.assertEqual(self.sql(f'SELECT COUNT(*) FROM {table} WHERE user_id IN ({ids});'), '0', table)
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM {table} WHERE user_id = '{outsider}';"), '1', table)

    def test_push_tokens_require_the_active_push_run(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temporary)
            settings, _ = self.push_run(root)
            with patch.object(ec2, 'upload'):
                ec2.reset_run(root / 'push2', root / 'members1200', settings, self.sql, True, encrypted_test_rows)
            with self.assertRaises(ValueError):
                ec2.prepare_push_tokens(root / 'push1', settings, self.sql)
            run = self.stopped_run(root)
            with self.assertRaises(ValueError):
                ec2.prepare_push_tokens(root / run['runName'], settings, self.sql)

    def unfinished_generation(self, fixture, key, status='PENDING', usage_date='CURRENT_DATE'):
        record = self.add_generation(fixture, key)
        self.sql(f"UPDATE diary_generations SET status = '{status}', image_object_key = NULL, "
                 f"completed_at = NULL, usage_date = {usage_date} WHERE id = '{record['id']}';")
        return record

    def test_failed_run_registration_recovers_after_a_later_run_and_allows_baseline_purge(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temporary)
            group, failed, completed = root / 'members', root / 'failed', root / 'completed'
            settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
            ec2.prepare_run(group, settings, self.sql)
            with patch.object(ec2, 'upload'), patch.object(cleanup, 'delete_images') as delete, \
                    patch.object(ec2, 'delete_images') as purge:
                with patch.object(ec2, 'set_active_run', side_effect=OSError('public registration interruption')):
                    with self.assertRaises(OSError):
                        ec2.reset_run(failed, group, settings, self.sql, True, encrypted_test_rows)
                ec2.reset_run(completed, group, settings, self.sql, True, encrypted_test_rows)
                completed_fixture = assets.load_fixture(completed)
                generated = self.add_generation(completed_fixture, completed_fixture['members'][0]['idempotencyKey'])
                snapshot = """SELECT jsonb_build_object(
                    'diaries', (SELECT jsonb_agg(d ORDER BY id) FROM diaries d),
                    'generations', (SELECT jsonb_agg(g ORDER BY id) FROM diary_generations g),
                    'feeds', (SELECT jsonb_agg(f ORDER BY id) FROM feeds f),
                    'tokens', (SELECT count(*) FROM refresh_tokens));"""
                before = self.sql(snapshot)
                members = (group / 'members.json').read_bytes()
                delete.reset_mock()
                ec2.cleanup_run(failed, settings, self.sql, True)
                self.assertEqual(self.sql(snapshot), before)
                self.assertTrue((failed / '.cleaned').is_file())
                self.assertEqual((group / 'active-run').read_text(), completed.name)
                self.assertEqual((group / 'members.json').read_bytes(), members)
                delete.assert_not_called()
                purge.assert_not_called()
                ec2.cleanup_run(completed, settings, self.sql, True)
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id = '{generated['id']}';"), '0')
                ec2.purge_baseline(group, settings, self.sql, True)
                self.assertEqual(self.sql('SELECT COUNT(*) FROM diaries;'), '0')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM users;'), '200')
                self.assertEqual((group / 'members.json').read_bytes(), members)

    def test_recovery_detects_work_in_every_status_even_for_deleted_diary_or_changed_owner(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temporary)
            group, failed = root / 'members', root / 'failed'
            settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
            ec2.prepare_run(group, settings, self.sql)
            with patch.object(ec2, 'upload'), patch.object(cleanup, 'delete_images') as delete:
                with patch.object(ec2, 'set_active_run', side_effect=OSError('public registration interruption')):
                    with self.assertRaises(OSError):
                        ec2.reset_run(failed, group, settings, self.sql, True, encrypted_test_rows)
                fixture = assets.load_fixture(failed)
                record = self.add_generation(fixture, fixture['members'][0]['idempotencyKey'])
                for status in ('PENDING', 'PROCESSING', 'FAILED', 'SUCCEEDED'):
                    self.sql(f"UPDATE diary_generations SET status = '{status}' WHERE id = '{record['id']}';")
                    with self.subTest(status=status), self.assertRaises(ValueError):
                        ec2.cleanup_run(failed, settings, self.sql, True)
                    proof = json.loads(self.sql(cleanup.preparation_recovery_sql(fixture)))
                    self.assertTrue(proof['membersValid'])
                    self.assertTrue(proof['workExists'])
                outsider = str(uuid.uuid4())
                self.sql(f"INSERT INTO users (id, name, nickname, profile_image_code, role) VALUES "
                         f"('{outsider}', '다른회원', '복구검증다른회원', 1, 'USER'); "
                         f"UPDATE diaries SET user_id = '{outsider}', deleted_at = CURRENT_TIMESTAMP "
                         f"WHERE id = (SELECT diary_id FROM diary_generations WHERE id = '{record['id']}');")
                with self.assertRaises(ValueError):
                    ec2.cleanup_run(failed, settings, self.sql, True)
                proof = json.loads(self.sql(cleanup.preparation_recovery_sql(fixture)))
                self.assertTrue(proof['membersValid'])
                self.assertTrue(proof['workExists'])
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id = '{record['id']}';"), '1')
                self.assertFalse((failed / '.cleaned').exists())
                delete.assert_not_called()

    def test_stopped_cleanup_removes_only_run_unfinished_work_and_refunds_each_usage_date_once(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            fixture = self.stopped_run(Path(temporary))
            keys = [member['idempotencyKey'] for member in fixture['members']]
            pending = self.unfinished_generation(fixture, keys[0])
            processing = self.unfinished_generation(fixture, keys[1], 'PROCESSING', 'CURRENT_DATE - 1')
            completed = self.add_generation(fixture, keys[2])
            failed = self.add_generation(fixture, keys[3])
            self.sql(f"UPDATE diary_generations SET status = 'FAILED', image_object_key = NULL "
                     f"WHERE id = '{failed['id']}';")
            other_run = self.unfinished_generation(fixture, str(uuid.uuid4()))
            ordinary = self.unfinished_generation(fixture, str(uuid.uuid4()))
            outsider = str(uuid.uuid4())
            self.sql(f"INSERT INTO users (id, name, nickname, profile_image_code, role) VALUES "
                     f"('{outsider}', '일반회원', '일반회원', 1, 'USER'); "
                     f"UPDATE diaries SET user_id = '{outsider}' WHERE id = "
                     f"(SELECT diary_id FROM diary_generations WHERE id = '{ordinary['id']}'); "
                     "INSERT INTO daily_generation_usage (user_id, usage_date, used_count, limit_count) VALUES "
                     f"('{pending['userId']}', CURRENT_DATE, 2, 3), "
                     f"('{pending['userId']}', CURRENT_DATE - 1, 1, 3);")
            baseline_count = self.sql('SELECT COUNT(*) FROM feeds;')

            result = json.loads(self.sql(cleanup_stopped.cleanup_sql(fixture)))

            self.assertEqual(result, {'removedGenerations': 2, 'removedDiaries': 2,
                                      'updatedUsageRows': 2, 'remainingTestWork': 1})
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id IN "
                                      f"('{pending['id']}', '{processing['id']}');"), '0')
            for record in [completed, failed, other_run, ordinary]:
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id = '{record['id']}';"), '1')
            self.assertEqual(self.sql('SELECT COUNT(*) FROM feeds;'), baseline_count)
            usage = f"SELECT used_count FROM daily_generation_usage WHERE user_id = '{pending['userId']}' "
            self.assertEqual(self.sql(usage + 'AND usage_date = CURRENT_DATE;'), '1')
            self.assertEqual(self.sql(usage + 'AND usage_date = CURRENT_DATE - 1;'), '0')

            repeated = json.loads(self.sql(cleanup_stopped.cleanup_sql(fixture)))
            self.assertEqual(repeated, {'removedGenerations': 0, 'removedDiaries': 0,
                                        'updatedUsageRows': 0, 'remainingTestWork': 1})
            self.assertEqual(self.sql(usage + 'AND usage_date = CURRENT_DATE;'), '1')
            self.assertEqual(self.sql(usage + 'AND usage_date = CURRENT_DATE - 1;'), '0')

    def test_stopped_cleanup_rolls_back_usage_and_work_when_deletion_fails(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            fixture = self.stopped_run(Path(temporary))
            pending = self.unfinished_generation(fixture, fixture['members'][0]['idempotencyKey'])
            self.sql("INSERT INTO daily_generation_usage (user_id, usage_date, used_count, limit_count) "
                     f"VALUES ('{pending['userId']}', CURRENT_DATE, 1, 3); "
                     "CREATE FUNCTION reject_test_delete() RETURNS trigger LANGUAGE plpgsql AS $$ "
                     "BEGIN RAISE EXCEPTION 'Test deletion failure'; END $$; "
                     "CREATE TRIGGER reject_test_delete BEFORE DELETE ON diaries "
                     "FOR EACH ROW EXECUTE FUNCTION reject_test_delete();")

            with self.assertRaises(subprocess.CalledProcessError):
                self.sql(cleanup_stopped.cleanup_sql(fixture))

            self.assertEqual(self.sql(f"SELECT used_count FROM daily_generation_usage "
                                      f"WHERE user_id = '{pending['userId']}' AND usage_date = CURRENT_DATE;"), '1')
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id = '{pending['id']}';"), '1')
            self.sql('DROP TRIGGER reject_test_delete ON diaries;')
            self.assertEqual(json.loads(self.sql(cleanup_stopped.cleanup_sql(fixture)))['removedGenerations'], 1)

    def test_stopped_cleanup_rejects_unfinished_work_with_an_image_or_feed(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            fixture = self.stopped_run(Path(temporary))
            record = self.add_generation(fixture, fixture['members'][0]['idempotencyKey'])
            self.sql(f"UPDATE diary_generations SET status = 'PROCESSING' WHERE id = '{record['id']}';")
            with self.assertRaises(subprocess.CalledProcessError):
                self.sql(cleanup_stopped.cleanup_sql(fixture))
            self.sql(f"UPDATE diary_generations SET image_object_key = NULL WHERE id = '{record['id']}'; "
                     "INSERT INTO feeds (id, diary_id, category_id) "
                     f"SELECT '{uuid.uuid4()}', diary_id, (SELECT MIN(id) FROM categories) "
                     f"FROM diary_generations WHERE id = '{record['id']}';")
            with self.assertRaises(subprocess.CalledProcessError):
                self.sql(cleanup_stopped.cleanup_sql(fixture))
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diary_generations WHERE id = '{record['id']}';"), '1')

    def test_two_runs_restore_login_and_quota_keep_accounts_and_preserve_unrelated_data(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temporary)
            group = root / 'members'
            settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
            ec2.prepare_run(group, settings, self.sql)
            # Retry an acknowledged-late registration using the same 200 identities.
            self.sql(prepare.members_sql(assets.load_fixture(group)))
            original = (group / 'members.json').read_bytes()
            account = assets.load_fixture(group)['members'][0]
            outsider, diary = str(uuid.uuid4()), str(uuid.uuid4())
            self.sql(f"INSERT INTO users (id, name, nickname, profile_image_code, role) VALUES "
                     f"('{outsider}', '다른회원', '다른회원', 1, 'USER'); "
                     f"INSERT INTO diaries (id, user_id, diary_date, source_text) VALUES "
                     f"('{diary}', '{outsider}', CURRENT_DATE, '보존할 일기'); "
                     f"INSERT INTO feeds (id, diary_id, category_id) VALUES "
                     f"('{uuid.uuid4()}', '{diary}', (SELECT MIN(id) FROM categories));")

            def s3_deleted(fixture, records):
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diaries WHERE user_id = '{account['id']}';"), '2')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM users;'), '201')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM feeds;'), '201')
                self.assertTrue(all(record['userId'] != outsider for record in records))
                self.assertTrue({record['id'] for record in records}.isdisjoint(
                    record['id'] for record in assets.seed_records(fixture)))

            with patch.object(ec2, 'upload') as upload, patch.object(cleanup, 'delete_images', side_effect=s3_deleted) as delete:
                ec2.reset_run(root / 'smoke1', group, settings, self.sql, True, encrypted_test_rows)
                first = assets.load_fixture(root / 'smoke1')
                snapshot = """SELECT jsonb_build_object(
                    'diaries', (SELECT jsonb_agg(d ORDER BY id) FROM diaries d),
                    'feeds', (SELECT jsonb_agg(f ORDER BY id) FROM feeds f),
                    'comments', (SELECT jsonb_agg(c ORDER BY id) FROM comments c),
                    'likes', (SELECT jsonb_agg(l ORDER BY id) FROM feed_likes l));"""
                baseline = self.sql(snapshot)
                generated = self.add_generation(first, first['members'][0]['idempotencyKey'])
                feed, actor = first['members'][0]['feedId'], first['members'][60]['id']
                like = str(uuid.uuid4())
                self.sql(f"INSERT INTO feeds (id, diary_id, category_id) "
                         f"SELECT '{uuid.uuid4()}', g.diary_id, f.category_id FROM diary_generations g, feeds f "
                         f"WHERE g.id = '{generated['id']}' AND f.id = '{feed}'; "
                         f"INSERT INTO comments (id, feed_id, author_id, content) "
                         f"VALUES ('{uuid.uuid4()}', '{feed}', '{actor}', '새 댓글'); "
                         "UPDATE comments SET content = '수정한 댓글', deleted_at = CURRENT_TIMESTAMP "
                         f"WHERE id = (SELECT id FROM comments WHERE feed_id = '{feed}' "
                         f"AND author_id <> '{actor}' ORDER BY id LIMIT 1); "
                         "DELETE FROM feed_likes WHERE id = (SELECT id FROM feed_likes ORDER BY id LIMIT 1); "
                         f"INSERT INTO feed_likes (id, feed_id, user_id) VALUES ('{like}', '{feed}', '{actor}'); "
                         f"UPDATE feeds SET comment_count = 3, like_count = 99 WHERE id = '{feed}'; "
                         "INSERT INTO notifications (id, recipient_user_id, actor_user_id, feed_id, type, source_action_id) "
                         f"VALUES ('{uuid.uuid4()}', '{account['id']}', '{actor}', '{feed}', 'LIKE', '{like}');")
                # Simulate the real refresh-token rotation and an exhausted generation quota.
                self.sql(f"UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = '{account['id']}'; "
                         f"INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES "
                         f"('{account['id']}', '{'a' * 64}', CURRENT_TIMESTAMP + INTERVAL '1 day'); "
                         f"INSERT INTO daily_generation_usage (user_id, usage_date, used_count, limit_count) "
                         f"VALUES ('{account['id']}', CURRENT_DATE, 3, 3);")
                ec2.reset_run(root / 'peak1', group, settings, self.sql, True, encrypted_test_rows)
                self.assertEqual(delete.call_count, 1)
                self.assertIn(generated, delete.call_args.args[1])
                upload.assert_called_once()
                self.assertEqual(baseline, self.sql(snapshot))
                self.assertEqual(self.sql('SELECT COUNT(*) FROM notifications;'), '0')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM users;'), '201')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM oauth_accounts;'), '200')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM refresh_tokens;'), '200')
                self.assertEqual(self.sql('SELECT COUNT(*) FROM daily_generation_usage;'), '0')
                token_hash = hashlib.sha256(account['refreshToken'].encode()).hexdigest()
                self.assertEqual(self.sql(f"SELECT token_hash FROM refresh_tokens WHERE user_id = '{account['id']}' "
                                          "AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP;"), token_hash)
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diaries WHERE id = '{first['members'][0]['diaryId']}';"), '1')
                cleanup.cleanup(root / 'peak1', execute_sql=self.sql, client_stopped=True)
                self.assertEqual(baseline, self.sql(snapshot))
                self.assertEqual(delete.call_count, 1)
                self.assertEqual(self.sql('SELECT COUNT(*) FROM refresh_tokens;'), '0')
                self.assertEqual(self.sql(f"SELECT COUNT(*) FROM diaries WHERE id = '{diary}';"), '1')
                self.assertEqual(original, (group / 'members.json').read_bytes())

    def test_processing_or_unknown_run_data_stops_cleanup_before_s3(self):
        with tempfile.TemporaryDirectory() as temporary, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temporary)
            group = root / 'members'
            settings = {'PGHOST': 'isolated', 'PGPORT': '5432', 'PGDATABASE': 'harudle_dev'}
            ec2.prepare_run(group, settings, self.sql)
            with patch.object(ec2, 'upload'), patch.object(cleanup, 'delete_images') as delete:
                directory = root / 'peak1'
                ec2.reset_run(directory, group, settings, self.sql, True, encrypted_test_rows)
                fixture = assets.load_fixture(directory)
                unknown = self.add_generation(fixture, str(uuid.uuid4()))
                with self.assertRaises(subprocess.CalledProcessError):
                    cleanup.cleanup(directory, execute_sql=self.sql, client_stopped=True)
                delete.assert_not_called()
                self.assertEqual(self.sql('SELECT COUNT(*) FROM diaries;'), '401')
                current_key = fixture['members'][0]['idempotencyKey']
                for status in ['PENDING', 'PROCESSING']:
                    self.sql(f"UPDATE diary_generations SET idempotency_key = '{current_key}', status = '{status}' "
                             f"WHERE id = '{unknown['id']}';")
                    with self.assertRaises(subprocess.CalledProcessError):
                        cleanup.cleanup(directory, execute_sql=self.sql, client_stopped=True)
                    delete.assert_not_called()
                self.sql(f"UPDATE diary_generations SET status = 'SUCCEEDED' WHERE id = '{unknown['id']}';")
                cleanup.cleanup(directory, execute_sql=self.sql, client_stopped=True)
                self.assertIn(unknown, delete.call_args.args[1])


if __name__ == '__main__':
    unittest.main()
