// E2E 스펙이 실행 중에 지나가는 화면. 스펙을 추가하거나 스펙이 지나는 화면이 바뀌면 함께 고친다.
// 영역 이름은 src/ 아래의 폴더다. 스펙이 src/의 파일을 직접 import하는 관계는 적지 않아도 된다.
export const SPEC_AREAS = {
  'admin-dashboard-list.spec.ts': ['pages/admin'],
  'admin-moderation.spec.ts': ['pages/admin', 'pages/login'],
  'album.spec.ts': ['pages/album'],
  'diary-detail.spec.ts': [
    'pages/album',
    'pages/diary-detail',
    'pages/feed-post',
  ],
  'diary-generation.spec.ts': [
    'pages/album',
    'pages/diary-detail',
    'pages/diary-write',
    'pages/feed',
    'pages/profile',
    'pages/setting',
  ],
  'diary-image-copy.spec.ts': ['pages/diary-detail'],
  'entry.spec.ts': [
    'pages/feed',
    'pages/landing',
    'pages/login',
    'pages/setting',
  ],
  'feed-actions.spec.ts': ['pages/feed', 'pages/profile', 'pages/setting'],
  'feed-category-scroll.spec.ts': ['pages/feed'],
  'feed-detail.spec.ts': ['pages/feed', 'pages/feed-detail'],
  'feed-layout.spec.ts': ['pages/feed'],
  'feed-post.spec.ts': [
    'pages/album',
    'pages/diary-detail',
    'pages/feed',
    'pages/feed-detail',
    'pages/feed-post',
  ],
  'feed-scroll-restoration.spec.ts': [
    'pages/album',
    'pages/feed',
    'pages/feed-detail',
    'pages/profile',
  ],
  'feed-search.spec.ts': ['pages/feed', 'pages/feed-detail', 'pages/search'],
  'feed-sort.spec.ts': ['pages/feed'],
  'landing-layout.spec.ts': ['pages/feed', 'pages/landing'],
  'landing.spec.ts': ['pages/feed', 'pages/landing', 'pages/login'],
  'legal-documents.spec.ts': ['pages/legal', 'pages/login'],
  'login.spec.ts': ['pages/feed', 'pages/login', 'pages/profile'],
  'notifications.spec.ts': ['pages/feed', 'pages/feed-detail', 'pages/profile'],
  'profile.spec.ts': ['pages/feed', 'pages/profile'],
  'santa-village-entry.spec.ts': ['events', 'pages/feed'],
  'setting.spec.ts': [
    'pages/account',
    'pages/feed',
    'pages/profile',
    'pages/setting',
  ],
  'terms-consent.spec.ts': [
    'pages/admin',
    'pages/album',
    'pages/blocked-users',
    'pages/consent',
    'pages/feed',
    'pages/feed-detail',
    'pages/landing',
    'pages/legal',
    'pages/login',
    'pages/profile',
    'pages/setting',
  ],
  'user-blocking.spec.ts': [
    'pages/blocked-users',
    'pages/feed',
    'pages/feed-detail',
    'pages/setting',
  ],
};

// 바뀌어도 E2E 결과가 달라지지 않는 파일.
export const IGNORED = [
  /\.test\.tsx?$/,
  /\.md$/,
  /^src\/test\//,
  /^docs\//,
  /^e2e-affected\//,
  /^eslint/,
  /^jest\./,
  /^\.prettier/,
];

// 모든 화면이 함께 쓰는 파일. import 관계로는 영향 범위를 좁힐 수 없다.
export const RUN_ALL = [
  /^src\/mocks\//,
  /^src\/styles\//,
  /^public\//,
  /^index\.html$/,
  /^manifest\.json$/,
  /^webpack\.config\.js$/,
  /^babel\.config\.json$/,
  /^package\.json$/,
  /^tsconfig\.json$/,
  /^playwright\.config\.ts$/,
];
