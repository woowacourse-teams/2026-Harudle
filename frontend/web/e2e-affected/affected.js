const SPEC = /^e2e\/(.+\.spec\.ts)$/;
const ROOT_SOURCE = /^src\/[^/]+$/;

// 'src/pages/feed/FeedPage.tsx' → 'pages/feed', 'src/events/santa-village/x.ts' → 'events'
export const toArea = (file) => {
  const page = /^src\/(pages\/[^/]+)\//.exec(file);
  if (page) return page[1];
  return file.startsWith('src/events/') ? 'events' : null;
};

const matches = (patterns, file) =>
  patterns.some((pattern) => pattern.test(file));

/**
 * 바뀐 파일로 결과가 달라질 수 있는 E2E 스펙을 고른다.
 * importers: 파일 → 그 파일을 import하는 파일 목록. 경로는 모두 frontend/web 기준이다.
 * 반환값의 all이 null이 아니면 전체 스펙이 영향받는다. 그 이유를 담는다.
 */
export const selectSpecs = ({
  changedFiles,
  importers,
  specAreas,
  ignored,
  runAll,
}) => {
  const specs = new Map();
  const areas = new Map();
  let all = null;

  const select = (spec, reason) => {
    if (!specs.has(spec)) specs.set(spec, reason);
  };

  const trace = (changed) => {
    const seen = new Set([changed]);
    const queue = [changed];
    while (queue.length > 0) {
      const file = queue.shift();
      const area = toArea(file);
      if (area && !areas.has(area)) areas.set(area, changed);

      for (const importer of importers.get(file) ?? []) {
        if (seen.has(importer)) continue;
        seen.add(importer);
        const spec = SPEC.exec(importer)?.[1];
        if (spec) {
          select(spec, `${changed}을 import한다`);
        } else if (ROOT_SOURCE.test(importer)) {
          // 화면을 라우트에 연결하는 import는 그 화면만의 영향이다.
          if (!area) all ??= `${changed}을 ${importer}가 쓴다`;
        } else {
          queue.push(importer);
        }
      }
    }
  };

  for (const file of changedFiles) {
    if (matches(ignored, file)) continue;
    const spec = SPEC.exec(file)?.[1];
    if (spec) select(spec, '스펙 파일이 바뀌었다');
    else if (matches(runAll, file) || ROOT_SOURCE.test(file))
      all ??= `${file}은 모든 화면이 함께 쓴다`;
    else if (file.startsWith('src/') || file.startsWith('e2e/')) trace(file);
    else all ??= `${file}의 영향 범위를 알 수 없다`;
  }

  const uncovered = [];
  for (const [area, changed] of areas) {
    const covering = Object.entries(specAreas).filter(([, visited]) =>
      visited.includes(area),
    );
    if (covering.length === 0) uncovered.push(area);
    for (const [spec] of covering)
      select(spec, `${area}를 지난다 (${changed})`);
  }

  return { all, specs, uncovered };
};

// 표와 실제 스펙 파일, 영역 폴더가 어긋난 곳을 찾는다.
export const findTableProblems = ({ specAreas, specFiles, existingAreas }) => {
  const problems = [];
  for (const spec of specFiles)
    if (!(spec in specAreas))
      problems.push(`${spec}이 e2e-affected/specAreas.js에 없다`);
  for (const [spec, visited] of Object.entries(specAreas)) {
    if (!specFiles.includes(spec))
      problems.push(`${spec}은 e2e/에 없는 스펙이다`);
    for (const area of visited)
      if (!existingAreas.includes(area))
        problems.push(`${spec}의 ${area}는 src/에 없는 폴더다`);
  }
  return problems;
};
