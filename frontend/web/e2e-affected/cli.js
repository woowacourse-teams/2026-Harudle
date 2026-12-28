// 바뀐 파일이 영향을 주는 E2E 스펙을 고른다.
//   node e2e-affected/cli.js            영향받는 스펙을 출력한다.
//   node e2e-affected/cli.js --run      출력한 뒤 그 스펙만 실행한다.
//   node e2e-affected/cli.js --base <ref>  비교 기준을 직접 정한다.
//   node e2e-affected/cli.js --files <a,b>  git 대신 지정한 파일이 바뀌었다고 보고 고른다.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';
import { findTableProblems, selectSpecs } from './affected.js';
import { IGNORED, RUN_ALL, SPEC_AREAS } from './specAreas.js';

const webRoot = path.resolve(import.meta.dirname, '..');
const log = (line = '') => process.stdout.write(`${line}\n`);
const git = (...args) =>
  execFileSync('git', args, { cwd: webRoot, encoding: 'utf8' }).trim();
const lines = (text) => text.split('\n').filter(Boolean);

// 작업 브랜치가 갈라져 나온 지점. 후보 중 HEAD와 가장 가까운 것을 고른다.
const findBase = () => {
  const candidates = ['origin/develop-frontend', 'origin/main', 'origin/dev'];
  let best = null;
  for (const ref of candidates) {
    try {
      const mergeBase = git('merge-base', 'HEAD', ref);
      const distance = Number(git('rev-list', '--count', `${mergeBase}..HEAD`));
      if (!best || distance < best.distance) best = { mergeBase, distance };
    } catch {
      // 없는 원격 브랜치는 건너뛴다.
    }
  }
  return best?.mergeBase ?? 'HEAD';
};

const getChangedFiles = (base) => {
  const prefix = git('rev-parse', '--show-prefix');
  const changed = [
    ...lines(git('diff', '--name-only', '--relative', base)),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
  ];
  // pnpm-lock.yaml은 frontend/에 있다. 의존성이 바뀌면 모든 화면이 영향받는다.
  const lockfile = path.posix.join(prefix, '..', 'pnpm-lock.yaml');
  const lockChanged = git('diff', '--name-only', base, '--', `:/${lockfile}`);
  return [...new Set([...changed, ...(lockChanged ? ['package.json'] : [])])];
};

const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

const resolveImport = (from, specifier) => {
  const target = path.posix.join(path.posix.dirname(from), specifier);
  return EXTENSIONS.map((extension) => target + extension).find((candidate) =>
    fs
      .statSync(path.join(webRoot, candidate), { throwIfNoEntry: false })
      ?.isFile(),
  );
};

const buildImporters = () => {
  const importers = new Map();
  const files = lines(
    git('ls-files', '--cached', '--others', '--exclude-standard', 'src', 'e2e'),
  )
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => fs.existsSync(path.join(webRoot, file)));
  for (const file of files) {
    const source = fs.readFileSync(path.join(webRoot, file), 'utf8');
    for (const { fileName } of ts.preProcessFile(source).importedFiles) {
      if (!fileName.startsWith('.')) continue;
      const imported = resolveImport(file, fileName);
      if (!imported) continue;
      if (!importers.has(imported)) importers.set(imported, []);
      importers.get(imported).push(file);
    }
  }
  return importers;
};

const listAreas = () => [
  ...fs
    .readdirSync(path.join(webRoot, 'src/pages'))
    .map((page) => `pages/${page}`),
  'events',
];

const args = process.argv.slice(2);
const baseIndex = args.indexOf('--base');
const base = baseIndex === -1 ? findBase() : args[baseIndex + 1];

const specFiles = fs
  .readdirSync(path.join(webRoot, 'e2e'))
  .filter((file) => file.endsWith('.spec.ts'));
const problems = findTableProblems({
  specAreas: SPEC_AREAS,
  specFiles,
  existingAreas: listAreas(),
});
if (problems.length > 0) {
  log('e2e-affected/specAreas.js를 고친다.');
  for (const problem of problems) log(`  ${problem}`);
  process.exit(1);
}

const filesIndex = args.indexOf('--files');
const changedFiles =
  filesIndex === -1 ? getChangedFiles(base) : args[filesIndex + 1].split(',');
const { all, specs, uncovered } = selectSpecs({
  changedFiles,
  importers: buildImporters(),
  specAreas: SPEC_AREAS,
  ignored: IGNORED,
  runAll: RUN_ALL,
});

log(`비교 기준 ${base.slice(0, 8)}, 바뀐 파일 ${changedFiles.length}개`);
if (all) {
  log(`전체 E2E가 영향받는다. ${all}.`);
  log('로컬에서는 돌리지 않는다. 전체 E2E는 PR CI가 실행한다.');
  process.exit(0);
}
if (uncovered.length > 0)
  log(
    `E2E가 지나지 않는 영역: ${uncovered.join(', ')}. 이 변경은 E2E로 확인되지 않는다.`,
  );
if (specs.size === 0) {
  log('영향받는 E2E가 없다.');
  process.exit(0);
}
log(`영향받는 E2E ${specs.size}개`);
for (const [spec, reason] of [...specs].sort())
  log(`  e2e/${spec}  ← ${reason}`);

if (args.includes('--run')) {
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      ...[...specs.keys()].map((spec) => `e2e/${spec}`),
    ],
    // E2E는 실제 서버 대신 MSW 목 서버로 실행한다.
    {
      cwd: webRoot,
      stdio: 'inherit',
      env: { ...process.env, USE_MSW: 'true' },
    },
  );
  process.exit(result.status ?? 1);
}
