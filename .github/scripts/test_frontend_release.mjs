import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { checkFrontendRelease } from './check-frontend-release.mjs';
import {
  compareVersions,
  evaluateRelease,
  isShippedWebFile,
  readChangelogSection,
} from './frontend-release-rules.mjs';

const web = 'frontend/web/src/pages/feed/FeedPage.tsx';

const changelog = (...versions) =>
  [
    '# 프론트엔드 변경 내역',
    ...versions.map((version) => `\n## ${version}\n\n- ${version} 변경입니다.`),
  ].join('\n');

describe('배포되는 웹 파일 판정', () => {
  it('사용자 화면 코드와 빌드 설정은 웹 변경이다', () => {
    for (const path of [
      'frontend/web/src/pages/feed/FeedPage.tsx',
      'frontend/web/src/shared/BottomSheet.tsx',
      'frontend/web/index.html',
      'frontend/web/webpack.config.js',
      'frontend/web/public/robots.txt',
    ]) {
      assert.equal(isShippedWebFile(path), true, path);
    }
  });

  it('관리자 화면, 의존성, 테스트, 문서, MSW, nginx, 백엔드는 웹 변경이 아니다', () => {
    for (const path of [
      'frontend/web/src/pages/admin/AdminPage.tsx',
      'frontend/web/package.json',
      'frontend/pnpm-lock.yaml',
      'frontend/nginx/default.conf',
      'frontend/web/src/shared/BottomSheet.test.tsx',
      'frontend/web/e2e/feed.spec.ts',
      'frontend/web/docs/releases.md',
      'frontend/web/CHANGELOG.md',
      'frontend/web/src/styles/README.md',
      'frontend/web/src/mocks/handlers.ts',
      'frontend/web/public/mockServiceWorker.js',
      'frontend/mobile/App.tsx',
      'backend/src/main/java/Main.java',
    ]) {
      assert.equal(isShippedWebFile(path), false, path);
    }
  });
});

describe('버전과 변경 내역', () => {
  it('버전을 숫자 순서로 비교한다', () => {
    assert.equal(compareVersions('2.10.0', '2.9.9'), 1);
    assert.equal(compareVersions('2.8.0', '2.8.0'), 0);
    assert.equal(compareVersions('2.7.1', '2.8.0'), -1);
  });

  it('버전 항목이 없거나 불릿이 없으면 거절한다', () => {
    assert.throws(
      () => readChangelogSection(changelog('2.8.0'), '2.9.0'),
      /'## 2.9.0' 항목이 정확히 하나/,
    );
    assert.throws(
      () => readChangelogSection('## 2.9.0\n\n내용만 있음', '2.9.0'),
      /불릿으로 작성/,
    );
  });
});

describe('dev 배포 검사', () => {

  it('웹 변경이 없으면 버전을 올리지 않아도 통과한다', () => {
    const result = evaluateRelease({
      changedFiles: ['frontend/web/src/pages/admin/AdminPage.tsx', 'backend/a.java'],
      headVersion: '2.8.0',
      baseVersion: '2.8.0',
      changelog: changelog('2.8.0'),
    });
    assert.equal(result.ok, true);
  });

  it('웹 변경이 있는데 버전이 운영과 같으면 실패한다', () => {
    const result = evaluateRelease({
      changedFiles: [web],
      headVersion: '2.8.0',
      baseVersion: '2.8.0',
      changelog: changelog('2.8.0'),
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.shippedFiles, [web]);
    assert.match(result.reason, /2\.8\.0보다 높지 않습니다/);
  });

  it('버전을 올렸지만 변경 내역이 없으면 실패한다', () => {
    const result = evaluateRelease({
      changedFiles: [web],
      headVersion: '2.9.0',
      baseVersion: '2.8.0',
      changelog: changelog('2.8.0'),
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /'## 2.9.0' 항목/);
  });

  it('QA 중 수정은 이미 올린 버전을 유지해도 통과한다', () => {
    const result = evaluateRelease({
      changedFiles: [web, 'frontend/web/src/shared/Toast.tsx'],
      headVersion: '2.9.0',
      baseVersion: '2.8.0',
      changelog: changelog('2.9.0', '2.8.0'),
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
    const cwd = mkdtempSync(join(tmpdir(), 'frontend-release-'));
    git(cwd, 'init', '-q', '-b', 'main');
    git(cwd, 'config', 'user.email', 'test@example.com');
    git(cwd, 'config', 'user.name', 'test');
    write(cwd, 'frontend/web/package.json', '{"version":"2.8.0"}');
    write(cwd, 'frontend/web/CHANGELOG.md', changelog('2.8.0'));
    write(cwd, web, 'v1');
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-q', '-m', 'release 2.8.0');
    git(cwd, 'switch', '-q', '-c', 'develop-frontend');
    return cwd;
  };

  it('main 이후 웹 변경과 버전 올림을 함께 읽는다', () => {
    const cwd = setup();
    try {
      write(cwd, web, 'v2');
      git(cwd, 'commit', '-q', '-am', 'feat');
      assert.equal(checkFrontendRelease({ cwd, base: 'main' }).ok, false);

      write(cwd, 'frontend/web/package.json', '{"version":"2.9.0"}');
      write(cwd, 'frontend/web/CHANGELOG.md', changelog('2.9.0', '2.8.0'));
      git(cwd, 'commit', '-q', '-am', 'chore: 2.9.0');
      assert.equal(checkFrontendRelease({ cwd, base: 'main' }).ok, true);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('main에만 있는 운영 수정은 검사 대상이 아니다', () => {
    const cwd = setup();
    try {
      git(cwd, 'switch', '-q', 'main');
      write(cwd, web, 'hotfix');
      git(cwd, 'commit', '-q', '-am', 'hotfix');
      git(cwd, 'switch', '-q', 'develop-frontend');
      write(cwd, 'frontend/web/src/pages/admin/AdminPage.tsx', 'admin');
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-q', '-m', 'admin');
      assert.equal(checkFrontendRelease({ cwd, base: 'main' }).ok, true);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
