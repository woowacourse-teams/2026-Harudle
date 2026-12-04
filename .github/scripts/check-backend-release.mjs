import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluateBackendRelease } from './backend-release-rules.mjs';
import { readGradleVersion } from './prepare-backend-release.mjs';

const MAX_LISTED_FILES = 20;

export function checkBackendRelease({
  cwd = process.cwd(),
  base = 'origin/main',
  head = 'HEAD',
} = {}) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const readVersion = (ref) =>
    readGradleVersion(git('show', `${ref}:backend/build.gradle`));

  // main에서 갈라진 뒤 head에만 있는 변경을 본다. 운영 hotfix처럼 main에만 있는 변경은 제외된다.
  const changedFiles = git('diff', '--name-only', `${base}...${head}`)
    .split('\n')
    .filter(Boolean);
  return evaluateBackendRelease({
    changedFiles,
    headVersion: readVersion(head),
    baseVersion: readVersion(base),
    changelog: git('show', `${head}:backend/CHANGELOG.md`),
  });
}

export function formatReport(result) {
  if (result.ok) return `통과: ${result.reason}`;
  const files = result.shippedFiles.slice(0, MAX_LISTED_FILES);
  const rest = result.shippedFiles.length - files.length;
  return [
    `실패: ${result.reason}`,
    '',
    '운영(main)에 없는 백엔드 변경 파일:',
    ...files.map((file) => `- ${file}`),
    ...(rest > 0 ? [`- 외 ${rest}개`] : []),
    '',
    '해결 방법: develop-backend에서 chore/backend-release-X.Y.Z 브랜치를 만들어',
    "backend/build.gradle의 version을 올리고 backend/CHANGELOG.md에 같은 버전 항목을 작성한 뒤,",
    'develop-backend 대상 PR로 병합하세요. 버전 기준은 backend/docs/releases.md를 따릅니다.',
  ].join('\n');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const head = process.argv[2] ?? 'HEAD';
  let report;
  try {
    const result = checkBackendRelease({ head });
    report = formatReport(result);
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    // build.gradle의 version 줄을 읽지 못한 경우처럼 판정 전에 실패한 이유도 요약에 남긴다.
    report = `실패: ${error.message}`;
    process.exitCode = 1;
  }
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## 백엔드 버전과 CHANGELOG 검사\n\n${report}\n`,
    );
  }
}
