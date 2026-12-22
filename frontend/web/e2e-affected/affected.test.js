/** @jest-environment node */
import { describe, expect, it } from '@jest/globals';
import { findTableProblems, selectSpecs } from './affected.js';

const specAreas = {
  'album.spec.ts': ['pages/album'],
  'feed.spec.ts': ['pages/feed'],
  'entry.spec.ts': ['pages/feed', 'pages/login'],
};
const importers = new Map([
  ['src/pages/album/DiaryItemRow.tsx', ['src/pages/album/AlbumPage.tsx']],
  ['src/pages/album/AlbumPage.tsx', ['src/App.tsx']],
  [
    'src/pages/album/copy.ts',
    ['src/pages/album/AlbumPage.tsx', 'e2e/feed.spec.ts'],
  ],
  [
    'src/domain/category/categoryList.ts',
    ['src/pages/feed/useCategoryList.ts'],
  ],
  [
    'src/pages/feed/useCategoryList.ts',
    ['src/pages/feed/FeedPage.tsx', 'src/pages/feed-post/FeedPostPage.tsx'],
  ],
  [
    'src/shared/BottomNavigation.tsx',
    ['src/shared/BottomNavigationLayout.tsx'],
  ],
  ['src/shared/BottomNavigationLayout.tsx', ['src/App.tsx']],
  ['e2e/auth.ts', ['e2e/album.spec.ts']],
]);
const select = (changedFiles) => {
  const { all, specs, uncovered } = selectSpecs({
    changedFiles,
    importers,
    specAreas,
    ignored: [/\.test\.tsx?$/, /\.md$/],
    runAll: [/^src\/styles\//],
  });
  return { all: all !== null, specs: [...specs.keys()].sort(), uncovered };
};

describe('selectSpecs', () => {
  it('화면의 파일이 바뀌면 그 화면을 지나는 스펙을 고른다', () => {
    expect(select(['src/pages/album/DiaryItemRow.tsx'])).toEqual({
      all: false,
      specs: ['album.spec.ts'],
      uncovered: [],
    });
  });

  it('도메인 코드가 바뀌면 그 코드를 쓰는 화면의 스펙을 모두 고른다', () => {
    expect(select(['src/domain/category/categoryList.ts'])).toEqual({
      all: false,
      specs: ['entry.spec.ts', 'feed.spec.ts'],
      uncovered: ['pages/feed-post'],
    });
  });

  it('스펙이 직접 import하는 파일이 바뀌면 그 스펙도 고른다', () => {
    expect(select(['src/pages/album/copy.ts']).specs).toEqual([
      'album.spec.ts',
      'feed.spec.ts',
    ]);
  });

  it('스펙 파일과 스펙이 쓰는 도우미가 바뀌면 해당 스펙을 고른다', () => {
    expect(select(['e2e/feed.spec.ts']).specs).toEqual(['feed.spec.ts']);
    expect(select(['e2e/auth.ts']).specs).toEqual(['album.spec.ts']);
  });

  it('라우트 파일이 화면 밖의 코드를 직접 쓰면 전체가 영향받는다', () => {
    expect(select(['src/shared/BottomNavigation.tsx']).all).toBe(true);
  });

  it('모든 화면이 함께 쓰는 파일이 바뀌면 전체가 영향받는다', () => {
    expect(select(['src/styles/theme.ts']).all).toBe(true);
    expect(select(['src/App.tsx']).all).toBe(true);
    expect(select(['webpack.config.js']).all).toBe(true);
  });

  it('테스트와 문서만 바뀌면 고르지 않는다', () => {
    expect(select(['src/pages/album/AlbumPage.test.tsx', 'README.md'])).toEqual(
      { all: false, specs: [], uncovered: [] },
    );
  });
});

describe('findTableProblems', () => {
  const check = (specFiles, existingAreas) =>
    findTableProblems({ specAreas, specFiles, existingAreas });
  const areas = ['pages/album', 'pages/feed', 'pages/login'];
  const files = Object.keys(specAreas);

  it('표와 스펙 파일, 폴더가 맞으면 문제가 없다', () => {
    expect(check(files, areas)).toEqual([]);
  });

  it('표에 없는 스펙, 사라진 스펙, 없는 폴더를 찾는다', () => {
    expect(check([...files, 'new.spec.ts'], areas)).toHaveLength(1);
    expect(check(['album.spec.ts', 'feed.spec.ts'], areas)).toHaveLength(1);
    expect(check(files, ['pages/album', 'pages/feed'])).toHaveLength(1);
  });
});
