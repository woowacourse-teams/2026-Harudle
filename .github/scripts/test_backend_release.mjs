import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { checkBackendRelease } from './check-backend-release.mjs';
import {
  evaluateBackendRelease,
  isShippedBackendFile,
} from './backend-release-rules.mjs';

const code = 'backend/src/main/java/com/harudle/feed/service/FeedListService.java';

const changelog = (...versions) =>
  [
    '# 백엔드 변경 내역',
    ...versions.map((version) => `\n## ${version}\n\n- ${version} 변경입니다.`),
  ].join('\n');

const gradle = (version) => `plugins {\n    id 'java'\n}\n\ngroup = 'com.harudle'\nversion = '${version}'\n`;

describe('운영에 배포되는 백엔드 파일 판정', () => {
  it('운영 코드, 설정, 마이그레이션, 빌드와 이미지 파일은 백엔드 변경이다', () => {
    for (const path of [
      code,
      'backend/src/main/resources/application.yml',
      'backend/src/main/resources/db/migration/V53__add_table.sql',
      'backend/build.gradle',
      'backend/settings.gradle',
      'backend/gradlew',
      'backend/gradle/wrapper/gradle-wrapper.properties',
      'backend/Dockerfile',
      'backend/docker-entrypoint.sh',
    ]) {
      assert.equal(isShippedBackendFile(path), true, path);
    }
  });

  it('테스트, 유지보수와 평가 도구, 부하 시험, 문서, 다른 영역은 백엔드 변경이 아니다', () => {
    for (const path of [
      'backend/src/test/java/com/harudle/feed/FeedTest.java',
      'backend/src/maintenance/java/com/harudle/Tool.java',
      'backend/src/maintenanceTest/java/com/harudle/ToolTest.java',
      'backend/src/searchEval/java/com/harudle/Eval.java',
      'backend/load-test/members.js',
      'backend/tools/codex-image-poc/run.mjs',
      'backend/codex-image-worker/index.mjs',
      'backend/compose.yaml',
      'backend/docs/releases.md',
      'backend/CHANGELOG.md',
      'backend/README.md',
      'backend/src/main/resources/README.md',
      'deploy/compose.prod.yaml',
      'frontend/web/src/pages/feed/FeedPage.tsx',
    ]) {
      assert.equal(isShippedBackendFile(path), false, path);
    }
  });
});

describe('dev 반영 전 검사', () => {
  it('백엔드 변경이 없으면 버전을 올리지 않아도 통과한다', () => {
    const result = evaluateBackendRelease({
      changedFiles: ['backend/load-test/members.js', 'backend/docs/a.md'],
      headVersion: '1.0.0',
      baseVersion: '1.0.0',
      changelog: changelog('1.0.0'),
    });
    assert.equal(result.ok, true);
  });

  it('백엔드 변경이 있는데 버전이 운영과 같으면 실패한다', () => {
    const result = evaluateBackendRelease({
      changedFiles: [code, 'backend/src/test/java/A.java'],
      headVersion: '1.0.0',
      baseVersion: '1.0.0',
      changelog: changelog('1.0.0'),
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.shippedFiles, [code]);
    assert.match(result.reason, /1\.0\.0보다 높지 않습니다/);
  });

  it('버전을 올렸지만 변경 내역이 없으면 실패한다', () => {
    const result = evaluateBackendRelease({
      changedFiles: [code],
      headVersion: '1.1.0',
      baseVersion: '1.0.0',
      changelog: changelog('1.0.0'),
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /'## 1.1.0' 항목/);
  });

  it('버전 형식이 맞지 않으면 실패한다', () => {
    const result = evaluateBackendRelease({
      changedFiles: [code],
      headVersion: '1.1.0-SNAPSHOT',
      baseVersion: '1.0.0',
      changelog: changelog('1.1.0-SNAPSHOT'),
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /MAJOR\.MINOR\.PATCH/);
  });

  it('QA 중 수정은 이미 올린 버전을 유지해도 통과한다', () => {
    const result = evaluateBackendRelease({
      changedFiles: [code, 'backend/src/main/resources/application.yml'],
      headVersion: '1.1.0',
      baseVersion: '1.0.0',
      changelog: changelog('1.1.0', '1.0.0'),
    });
    assert.equal(result.ok, true);
  });
});

describe('git 저장소에서 검사', () => {
  const git = (cwd, ...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  const write = (cwd, path, content) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  };
  const setup = () => {
    const cwd = mkdtempSync(join(tmpdir(), 'backend-release-'));
    git(cwd, 'init', '-q', '-b', 'main');
    git(cwd, 'config', 'user.email', 'test@example.com');
    git(cwd, 'config', 'user.name', 'test');
    write(cwd, 'backend/build.gradle', gradle('1.0.0'));
    write(cwd, 'backend/CHANGELOG.md', changelog('1.0.0'));
    write(cwd, code, 'v1');
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-q', '-m', 'release 1.0.0');
    git(cwd, 'switch', '-q', '-c', 'develop-backend');
    return cwd;
  };

  it('main 이후 백엔드 변경과 버전 올림을 함께 읽는다', () => {
    const cwd = setup();
    try {
      write(cwd, code, 'v2');
      git(cwd, 'commit', '-q', '-am', 'feat');
      assert.equal(checkBackendRelease({ cwd, base: 'main' }).ok, false);

      write(cwd, 'backend/build.gradle', gradle('1.1.0'));
      write(cwd, 'backend/CHANGELOG.md', changelog('1.1.0', '1.0.0'));
      git(cwd, 'commit', '-q', '-am', 'chore: 1.1.0');
      assert.equal(checkBackendRelease({ cwd, base: 'main' }).ok, true);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('main에만 있는 운영 수정은 검사 대상이 아니다', () => {
    const cwd = setup();
    try {
      git(cwd, 'switch', '-q', 'main');
      write(cwd, code, 'hotfix');
      git(cwd, 'commit', '-q', '-am', 'hotfix');
      git(cwd, 'switch', '-q', 'develop-backend');
      write(cwd, 'backend/load-test/members.js', 'load');
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-q', '-m', 'load test');
      assert.equal(checkBackendRelease({ cwd, base: 'main' }).ok, true);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('운영 경로의 파일을 운영 밖으로 옮겨도 백엔드 변경으로 본다', () => {
    const cwd = setup();
    try {
      mkdirSync(join(cwd, 'backend/tools'), { recursive: true });
      git(cwd, 'mv', code, 'backend/tools/FeedListService.java');
      git(cwd, 'commit', '-q', '-m', 'move');
      const result = checkBackendRelease({ cwd, base: 'main' });
      assert.equal(result.ok, false);
      assert.deepEqual(result.shippedFiles, [code]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('운영 밖 경로 안에서 옮긴 파일은 백엔드 변경이 아니다', () => {
    const cwd = setup();
    try {
      write(cwd, 'backend/tools/a.mjs', 'tool');
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-q', '-m', 'tool');
      git(cwd, 'branch', '-f', 'main');
      git(cwd, 'mv', 'backend/tools/a.mjs', 'backend/tools/b.mjs');
      git(cwd, 'commit', '-q', '-m', 'move tool');
      assert.equal(checkBackendRelease({ cwd, base: 'main' }).ok, true);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('한글 파일 이름도 실제 경로로 읽는다', () => {
    const cwd = setup();
    try {
      const korean = 'backend/src/main/resources/설정.json';
      write(cwd, korean, '{}');
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-q', '-m', 'korean');
      const result = checkBackendRelease({ cwd, base: 'main' });
      assert.equal(result.ok, false);
      assert.deepEqual(result.shippedFiles, [korean]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('build.gradle에서 버전 줄을 읽지 못하면 오류를 낸다', () => {
    const cwd = setup();
    try {
      write(cwd, 'backend/build.gradle', "plugins {\n    id 'java'\n}\n");
      write(cwd, code, 'v2');
      git(cwd, 'commit', '-q', '-am', 'broken');
      assert.throws(() => checkBackendRelease({ cwd, base: 'main' }), /version = 'X\.Y\.Z'/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
