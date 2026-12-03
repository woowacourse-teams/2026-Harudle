export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function compareVersions(left, right) {
  const a = left.split('.').map(BigInt);
  const b = right.split('.').map(BigInt);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

// 해당 버전의 변경 내역 본문을 반환한다. 항목이 하나가 아니거나 불릿이 없으면 오류를 던진다.
export function readChangelogSection(changelog, version) {
  const sections = [...changelog.matchAll(/^## (.+)\r?$/gm)];
  const matches = sections.filter((section) => section[1].trim() === version);
  if (matches.length !== 1) {
    throw new Error(
      `CHANGELOG.md에 '## ${version}' 항목이 정확히 하나 필요합니다.`,
    );
  }
  const section = matches[0];
  const next = sections.find((candidate) => candidate.index > section.index);
  const changes = changelog
    .slice(section.index + section[0].length, next?.index)
    .trim();
  if (!/^- \S/m.test(changes)) {
    throw new Error('해당 버전의 변경 내역을 불릿으로 작성하세요.');
  }
  return changes;
}

const WEB_ROOT = 'frontend/web/';

// 사용자에게 배포되지 않거나 팀 규칙상 웹 버전을 올리지 않는 변경이다.
// 관리자 화면, 의존성(package.json), 테스트, 문서(.md), 개발용 MSW는 웹 버전 기준에서 제외한다.
const EXCLUDED_DIRECTORIES = [
  'src/pages/admin/',
  'src/mocks/',
  'src/test/',
  'e2e/',
  'docs/',
];
const EXCLUDED_FILES = new Set([
  'package.json',
  'public/mockServiceWorker.js',
  '.prettierignore',
  'eslint.config.js',
  'jest.config.js',
  'jest.setup.ts',
  'playwright.config.ts',
  'tsconfig.json',
]);
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const DOCUMENT_FILE = /\.md$/;

export function isShippedWebFile(path) {
  if (!path.startsWith(WEB_ROOT)) return false;
  const relative = path.slice(WEB_ROOT.length);
  if (
    EXCLUDED_FILES.has(relative) ||
    TEST_FILE.test(relative) ||
    DOCUMENT_FILE.test(relative)
  )
    return false;
  return !EXCLUDED_DIRECTORIES.some((directory) =>
    relative.startsWith(directory),
  );
}

// 운영(main)에 없는 웹 변경이 있으면 버전이 main보다 높고 그 버전의 변경 내역이 있어야 한다.
export function evaluateRelease({
  changedFiles,
  headVersion,
  baseVersion,
  changelog,
}) {
  const shippedFiles = changedFiles.filter(isShippedWebFile);
  if (shippedFiles.length === 0) {
    return { ok: true, shippedFiles, reason: '운영에 없는 웹 변경이 없습니다.' };
  }
  if (typeof headVersion !== 'string' || !SEMVER.test(headVersion)) {
    return {
      ok: false,
      shippedFiles,
      reason: `웹 버전 '${headVersion}'이 MAJOR.MINOR.PATCH 형식이 아닙니다.`,
    };
  }
  if (compareVersions(headVersion, baseVersion) <= 0) {
    return {
      ok: false,
      shippedFiles,
      reason: `운영에 없는 웹 변경이 있지만 웹 버전이 운영(main)의 ${baseVersion}보다 높지 않습니다.`,
    };
  }
  try {
    readChangelogSection(changelog, headVersion);
  } catch (error) {
    return { ok: false, shippedFiles, reason: error.message };
  }
  return {
    ok: true,
    shippedFiles,
    reason: `웹 버전 ${headVersion}과 변경 내역을 확인했습니다.`,
  };
}
