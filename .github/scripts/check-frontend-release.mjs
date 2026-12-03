import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluateRelease } from './frontend-release-rules.mjs';

const MAX_LISTED_FILES = 20;

export function checkFrontendRelease({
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
    JSON.parse(git('show', `${ref}:frontend/web/package.json`)).version;

  // main에서 갈라진 뒤 head에만 있는 변경을 본다. 운영 hotfix처럼 main에만 있는 변경은 제외된다.
  const changedFiles = git('diff', '--name-only', `${base}...${head}`)
    .split('\n')
    .filter(Boolean);
  return evaluateRelease({
    changedFiles,
    headVersion: readVersion(head),
    baseVersion: readVersion(base),
    changelog: git('show', `${head}:frontend/web/CHANGELOG.md`),
  });
}

export function formatReport(result) {
  if (result.ok) return `통과: ${result.reason}`;
  const files = result.shippedFiles.slice(0, MAX_LISTED_FILES);
  const rest = result.shippedFiles.length - files.length;
  return [
    `실패: ${result.reason}`,
    '',
    '운영(main)에 없는 웹 변경 파일:',
    ...files.map((file) => `- ${file}`),
    ...(rest > 0 ? [`- 외 ${rest}개`] : []),
    '',
    '해결 방법: develop-frontend에서 chore/web-version-X.Y.Z 브랜치를 만들어',
    'frontend/web/package.json의 version을 올리고 CHANGELOG.md에 같은 버전 항목을 작성한 뒤,',
    'develop-frontend 대상 PR로 병합하세요. 초안은 .agents/skills/frontend-release-draft 스킬로 만들 수 있습니다.',
    '버전 기준은 frontend/web/docs/releases.md를 따릅니다.',
  ].join('\n');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const head = process.argv[2] ?? 'HEAD';
  const result = checkFrontendRelease({ head });
  const report = formatReport(result);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## 웹 버전과 CHANGELOG 검사\n\n${report}\n`,
    );
  }
  if (!result.ok) process.exitCode = 1;
}
