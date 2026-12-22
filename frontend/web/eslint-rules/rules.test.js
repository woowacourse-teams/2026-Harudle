/** @jest-environment node */
import { describe, it } from '@jest/globals';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import harudle from './index.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const test = (name, cases) => {
  ruleTester.run(name, harudle.rules[name], cases);
};

test('named-function-return-type', {
  valid: [
    'const getToday = (): string => "2026-12-16";',
    'const useFeed = function (): void {};',
    // 컴포넌트는 반환 타입을 생략한다.
    'const FeedPage = () => <main />;',
    // 인자로 바로 넘기는 콜백은 받는 쪽이 타입을 정한다.
    'useEffect(() => { load(); }, []);',
    'const names = users.map((user) => user.name);',
    // 변수에 함수 타입을 적었으면 반환 타입도 정해져 있다.
    'const handleClick: () => void = () => {};',
  ],
  invalid: [
    {
      code: 'const handleClick = () => { submit(); };',
      errors: [{ messageId: 'missing' }],
    },
    {
      code: 'const useFeed = () => useState(0);',
      errors: [{ messageId: 'missing' }],
    },
    { code: 'function getToday() {}', errors: [{ messageId: 'missing' }] },
  ],
});

test('export-default-identifier', {
  valid: ['const FeedPage = () => <main />;\nexport default FeedPage;'],
  invalid: [
    {
      code: 'export default memo(FeedItem);',
      errors: [{ messageId: 'inline' }],
    },
    {
      code: 'export default () => <main />;',
      errors: [{ messageId: 'inline' }],
    },
  ],
});

test('emotion-style-declaration', {
  valid: [
    'const titleStyle = css`color: red;`;',
    'const tileStyle = (active: boolean) => css`opacity: ${active ? 1 : 0};`;',
    'const A = () => <p css={titleStyle} />;',
    'const A = () => <p css={[titleStyle, activeStyle]} />;',
    'const A = () => <p css={tileStyle(active)} />;',
  ],
  invalid: [
    {
      code: 'const title = css`color: red;`;',
      errors: [{ messageId: 'nameSuffix' }],
    },
    {
      code: 'const tile = (active: boolean) => css`opacity: 1;`;',
      errors: [{ messageId: 'nameSuffix' }],
    },
    {
      code: 'const titleStyle = css({ color: "red" });',
      errors: [{ messageId: 'objectCall' }],
    },
    {
      code: 'const A = () => <p css={css`color: red;`} />;',
      errors: [{ messageId: 'inline' }],
    },
    {
      code: 'const A = () => <p css={{ color: "red" }} />;',
      errors: [{ messageId: 'inline' }],
    },
  ],
});

test('styles-below-component', {
  valid: [
    'const A = () => <p css={titleStyle} />;\nexport default A;\nconst titleStyle = css`color: red;`;',
    // default export가 없는 파일은 순서를 검사하지 않는다.
    'export const titleStyle = css`color: red;`;',
  ],
  invalid: [
    {
      code: 'const titleStyle = css`color: red;`;\nconst A = () => <p css={titleStyle} />;\nexport default A;',
      errors: [{ messageId: 'above' }],
    },
    {
      code: 'const tileStyle = (active: boolean) => css`opacity: 1;`;\nconst A = () => <p />;\nexport default A;',
      errors: [{ messageId: 'above' }],
    },
  ],
});

test('theme-colors', {
  valid: [
    'const titleStyle = css`color: ${theme.colors.foreground.neutral};`;',
    'const shadowStyle = css`box-shadow: 0 0 4px color-mix(in srgb, ${theme.colors.foreground.brand} 14%, transparent);`;',
    'const resetStyle = css`background: transparent; color: currentColor;`;',
    'const whiteSpaceStyle = css`white-space: nowrap;`;',
    'const href = "#faq";',
    // 토큰을 정의하는 곳에서는 값을 적는다.
    { code: 'const white = "#FFFFFF";', filename: 'src/styles/theme.ts' },
  ],
  invalid: [
    {
      code: 'const titleStyle = css`color: #fff;`;',
      errors: [{ messageId: 'literal', data: { color: '#fff' } }],
    },
    {
      code: 'const titleStyle = css`border: 1px solid ${a}; background: #1A2b3C;`;',
      errors: [{ messageId: 'literal', data: { color: '#1A2b3C' } }],
    },
    {
      code: 'const glowStyle = css`box-shadow: 0 0 14px rgb(189 165 255 / 45%);`;',
      errors: [
        { messageId: 'literal', data: { color: 'rgb(189 165 255 / 45%)' } },
      ],
    },
    {
      code: 'const titleStyle = css`color: white;`;',
      errors: [{ messageId: 'literal', data: { color: 'white' } }],
    },
    {
      code: 'const buttonStyle = (kakao: boolean) => css`background: ${kakao ? "#FEE500" : a};`;',
      errors: [{ messageId: 'literal', data: { color: '#FEE500' } }],
    },
    {
      code: 'const COLORS = { marker: "rgba(17, 17, 24, 0.04)" };',
      errors: [{ messageId: 'literal' }],
    },
  ],
});

test('theme-palette-reference', {
  valid: [
    {
      code: 'const palette = { white: "#FFFFFF" };\nexport const theme = { colors: { background: { surface: palette.white, backdrop: `color-mix(in srgb, ${palette.white} 40%, transparent)` } } };',
      filename: 'src/styles/theme.ts',
    },
    // theme.ts가 아닌 파일은 검사하지 않는다.
    {
      code: 'const theme = { name: "light" };',
      filename: 'src/pages/feed/FeedPage.tsx',
    },
  ],
  invalid: [
    {
      code: 'export const theme = { colors: { background: { neutralSubtle: "#F5F4F7" } } };',
      filename: 'src/styles/theme.ts',
      errors: [{ messageId: 'raw' }],
    },
    {
      code: 'export const theme = { colors: { stroke: { focusRing: `rgb(115 85 218 / 35%)` } } };',
      filename: 'src/styles/theme.ts',
      errors: [{ messageId: 'raw' }],
    },
  ],
});

test('api-request-state', {
  valid: [
    'const [request, setRequest] = useState<ApiRequest<Diary>>({ status: "idle" });',
    'const [isOpen, setIsOpen] = useState(false);',
    'const [pendingUserId, setPendingUserId] = useState<string | null>(null);',
    {
      code: 'interface ApiRequestLoading { readonly status: "loading" }',
      filename: 'src/shared/api.ts',
    },
    'interface Generation { readonly status: "PROCESSING" }',
  ],
  invalid: [
    {
      code: 'const [isLoading, setIsLoading] = useState(true);',
      errors: [{ messageId: 'flag', data: { name: 'isLoading' } }],
    },
    {
      code: 'const [submitting, setSubmitting] = useState(false);',
      errors: [{ messageId: 'flag', data: { name: 'submitting' } }],
    },
    {
      code: 'type FeedState = { status: "loading" } | { status: "done"; feed: Feed };',
      filename: 'src/pages/feed/useFeed.ts',
      errors: [{ messageId: 'redefine' }],
    },
  ],
});

test('no-raw-fetch', {
  valid: [
    'const response = await authFetch(url);',
    'const response = await publicFetch(url);',
    { code: 'fetch(info, init);', filename: 'src/shared/auth.ts' },
  ],
  invalid: [
    {
      code: 'const response = await fetch(url);',
      filename: 'src/domain/category/categoryList.ts',
      errors: [{ messageId: 'raw' }],
    },
    {
      code: 'window.fetch(url);',
      filename: 'src/pages/feed/feedApi.ts',
      errors: [{ messageId: 'raw' }],
    },
  ],
});

test('request-outside-ui', {
  valid: [
    {
      code: 'export const getFeed = async (): Promise<Response> => authFetch(url);',
      filename: 'src/domain/feeds/feedDetail.ts',
    },
    {
      code: 'const response = await publicFetch(url);',
      filename: 'src/pages/profile/profileApi.ts',
    },
    // 요청 함수를 부르는 것은 괜찮다.
    {
      code: 'const feed = await getFeed(id);',
      filename: 'src/pages/album/useMonthlyDiaries.ts',
    },
  ],
  invalid: [
    {
      code: 'const response = await authFetch(url);',
      filename: 'src/pages/feed/FeedPage.tsx',
      errors: [{ messageId: 'inUi', data: { name: 'authFetch' } }],
    },
    {
      code: 'const response = await publicFetch(url);',
      filename: 'src/pages/album/useMonthlyDiaries.ts',
      errors: [{ messageId: 'inUi', data: { name: 'publicFetch' } }],
    },
  ],
});

test('storage-key-naming', {
  valid: [
    'localStorage.getItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY);',
    'sessionStorage.setItem(DIARY_CONTENT_SESSION_STORAGE_KEY, content);',
    'const DIARY_ID_LOCAL_STORAGE_KEY = "harudle.guest-trial.diary-id";',
    'const DRAFT_SESSION_STORAGE_KEY = "harudle.diary.draft";',
    {
      code: 'const DIARY_CONTENT_SESSION_STORAGE_KEY = "harudle:diary-content";',
      options: [{ legacyValues: ['harudle:diary-content'] }],
    },
    // 저장소가 아닌 키는 검사하지 않는다.
    'const SEARCH_QUERY_KEY = "q";',
    'cache.getItem("key");',
  ],
  invalid: [
    {
      code: 'localStorage.getItem("harudle.has-completed-oauth");',
      errors: [
        {
          messageId: 'constant',
          data: { storage: 'localStorage', suffix: '_LOCAL_STORAGE_KEY' },
        },
      ],
    },
    {
      code: 'localStorage.removeItem(LAST_LOGIN_KEY);',
      errors: [{ messageId: 'constant' }],
    },
    // sessionStorage에 localStorage용 키를 넘긴 경우.
    {
      code: 'window.sessionStorage.setItem(DIARY_ID_LOCAL_STORAGE_KEY, id);',
      errors: [
        {
          messageId: 'constant',
          data: { storage: 'sessionStorage', suffix: '_SESSION_STORAGE_KEY' },
        },
      ],
    },
    {
      code: 'const DIARY_CONTENT_SESSION_STORAGE_KEY = "harudle:diary-content";',
      errors: [{ messageId: 'value' }],
    },
    {
      code: 'const DEVICE_LOCAL_STORAGE_KEY = "harudle.push.deviceId";',
      errors: [{ messageId: 'value' }],
    },
    {
      code: 'const LOGIN_LOCAL_STORAGE_KEY = "harudle.has-completed-oauth";',
      errors: [{ messageId: 'value' }],
    },
  ],
});

test('no-unreviewed-observer', {
  valid: ['const controller = new AbortController();'],
  invalid: [
    {
      code: 'const observer = new ResizeObserver(update);',
      errors: [{ messageId: 'observer', data: { name: 'ResizeObserver' } }],
    },
    {
      code: 'new IntersectionObserver(update, { root });',
      errors: [
        { messageId: 'observer', data: { name: 'IntersectionObserver' } },
      ],
    },
  ],
});

test('import-boundaries', {
  valid: [
    {
      code: 'import FeedItem from "./FeedItem";',
      filename: 'src/pages/feed/FeedPage.tsx',
    },
    {
      code: 'import { isGuestTrial } from "../useGuestTrial";',
      filename: 'src/pages/feed/guest-trial/GuestTrialSheet.tsx',
    },
    {
      code: 'import { authFetch } from "../../shared/auth";\nimport { getFeed } from "../../domain/feeds/feed";',
      filename: 'src/pages/feed/feedApi.ts',
    },
    {
      code: 'import { useState } from "react";',
      filename: 'src/pages/feed/FeedPage.tsx',
    },
    // 라우트를 조립하는 파일은 모든 영역을 불러온다.
    {
      code: 'import LandingRoutes from "./pages/landing/LandingRoutes";',
      filename: 'src/App.tsx',
    },
  ],
  invalid: [
    {
      code: 'import useProfile from "../setting/useProfile";',
      filename: 'src/pages/account/AccountPage.tsx',
      errors: [{ messageId: 'crossPage', data: { target: 'pages/setting' } }],
    },
    {
      code: 'import { isCanonicalUuid } from "../../landing/guestTrialUuid";',
      filename: 'src/pages/feed/guest-trial/guestTrialApi.ts',
      errors: [
        { messageId: 'nonPrecedent', data: { target: 'pages/landing' } },
      ],
    },
    {
      code: 'import { handlers } from "../../mocks/handlers";',
      filename: 'src/domain/feeds/feed.ts',
      errors: [{ messageId: 'nonPrecedent', data: { target: 'mocks' } }],
    },
    {
      code: 'import FeedItem from "../pages/feed/FeedItem";',
      filename: 'src/shared/FeedPreview.tsx',
      errors: [
        { messageId: 'upward', data: { area: 'shared', target: 'pages/feed' } },
      ],
    },
    {
      code: 'export { default } from "../../pages/feed/FeedItem";',
      filename: 'src/domain/feeds/index.ts',
      errors: [
        { messageId: 'upward', data: { area: 'domain', target: 'pages/feed' } },
      ],
    },
  ],
});

test('page-folder-depth', {
  valid: [
    { code: 'const a = 1;', filename: 'src/pages/feed/FeedPage.tsx' },
    {
      code: 'const a = 1;',
      filename: 'src/pages/feed/guest-trial/guestTrialApi.ts',
    },
    { code: 'const a = 1;', filename: 'src/shared/feed/detail/like.ts' },
  ],
  invalid: [
    {
      code: 'const a = 1;',
      filename: 'src/pages/feed/guest-trial/sheet/GuestTrialSheet.tsx',
      errors: [{ messageId: 'deep' }],
    },
  ],
});

test('eslint-disable-reason', {
  valid: [
    '// eslint-disable-next-line no-console -- 개발 서버에서만 남기는 로그다\nconsole.log(1);',
    '/* eslint-disable no-console -- 스크립트 전체가 로그를 출력한다 */',
    '// 일반 주석',
  ],
  invalid: [
    {
      code: '// eslint-disable-next-line no-console\nconsole.log(1);',
      errors: [{ messageId: 'missing' }],
    },
    {
      code: '/* eslint-disable no-console */\nconsole.log(1);',
      errors: [{ messageId: 'missing' }],
    },
  ],
});
