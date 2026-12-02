import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isShippedWebFile } from './frontend-release-rules.mjs';

const MERGE_SUBJECT = /^Merge pull request #(\d+) from /;

// 다음 릴리스 후보에 들어갈 PR을 모은다. 운영(main)에 없는 develop-frontend 병합 PR이 대상이다.
export function collectFrontendRelease({
  cwd = process.cwd(),
  base = 'origin/main',
  head = 'origin/develop-frontend',
} = {}) {
  const run = (command, args) =>
    execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const readVersion = (ref) =>
    JSON.parse(run('git', ['show', `${ref}:frontend/web/package.json`]))
      .version;

  const commits = run('git', [
    'log',
    '--first-parent',
    '--format=%H%x09%s',
    `${base}..${head}`,
  ])
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, subject] = line.split('\t');
      return { sha, subject, pr: Number(MERGE_SUBJECT.exec(subject)?.[1]) };
    });

  const pullRequests = commits
    .filter((commit) => commit.pr)
    .map((commit) => {
      const pr = JSON.parse(
        run('gh', [
          'pr',
          'view',
          String(commit.pr),
          '--json',
          'number,title,body,url,headRefName,mergedAt,files',
        ]),
      );
      const files = pr.files.map((file) => file.path);
      return {
        number: pr.number,
        title: pr.title,
        url: pr.url,
        branch: pr.headRefName,
        mergedAt: pr.mergedAt,
        shipsWebChange: files.some(isShippedWebFile),
        shippedFiles: files.filter(isShippedWebFile),
        body: pr.body,
      };
    });

  return {
    baseVersion: readVersion(base),
    headVersion: readVersion(head),
    pullRequests,
    // PR 없이 들어간 커밋은 사람이 직접 확인해야 한다.
    directCommits: commits
      .filter((commit) => !commit.pr)
      .map(({ sha, subject }) => ({ sha, subject })),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(JSON.stringify(collectFrontendRelease(), null, 2));
}
