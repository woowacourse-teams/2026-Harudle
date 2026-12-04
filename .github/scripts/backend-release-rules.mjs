import {
  SEMVER,
  compareVersions,
  readChangelogSection,
} from './frontend-release-rules.mjs';

const BACKEND_ROOT = 'backend/';

// 운영 서버 이미지에 들어가는 경로만 백엔드 변경으로 본다.
// 테스트, 유지보수 도구(src/maintenance), 검색 평가(src/searchEval), 부하 시험(load-test),
// 실험 도구(tools, codex-image-worker), 로컬 compose와 문서는 운영 결과물이 아니다.
const SHIPPED_DIRECTORIES = ['src/main/', 'gradle/'];
const SHIPPED_FILES = new Set([
  'build.gradle',
  'settings.gradle',
  'gradlew',
  'Dockerfile',
  'docker-entrypoint.sh',
]);
const DOCUMENT_FILE = /\.md$/;

export function isShippedBackendFile(path) {
  if (!path.startsWith(BACKEND_ROOT)) return false;
  const relative = path.slice(BACKEND_ROOT.length);
  if (DOCUMENT_FILE.test(relative)) return false;
  return (
    SHIPPED_FILES.has(relative) ||
    SHIPPED_DIRECTORIES.some((directory) => relative.startsWith(directory))
  );
}

// 운영(main)에 없는 백엔드 변경이 있으면 버전이 main보다 높고 그 버전의 변경 내역이 있어야 한다.
export function evaluateBackendRelease({
  changedFiles,
  headVersion,
  baseVersion,
  changelog,
}) {
  const shippedFiles = changedFiles.filter(isShippedBackendFile);
  if (shippedFiles.length === 0) {
    return {
      ok: true,
      shippedFiles,
      reason: '운영에 없는 백엔드 변경이 없습니다.',
    };
  }
  if (typeof headVersion !== 'string' || !SEMVER.test(headVersion)) {
    return {
      ok: false,
      shippedFiles,
      reason: `백엔드 버전 '${headVersion}'이 MAJOR.MINOR.PATCH 형식이 아닙니다.`,
    };
  }
  if (compareVersions(headVersion, baseVersion) <= 0) {
    return {
      ok: false,
      shippedFiles,
      reason: `운영에 없는 백엔드 변경이 있지만 백엔드 버전이 운영(main)의 ${baseVersion}보다 높지 않습니다.`,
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
    reason: `백엔드 버전 ${headVersion}과 변경 내역을 확인했습니다.`,
  };
}
