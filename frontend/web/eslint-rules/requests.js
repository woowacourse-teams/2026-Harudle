import { isSourceFile } from './paths.js';

const REQUEST_FLAG_NAME = /^(is)?(loading|fetching|submitting|pending)$/i;

export const apiRequestState = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      redefine:
        "요청 상태 타입을 새로 만들지 않는다. src/shared/api.ts의 ApiRequest<T>를 쓴다. 예: useState<ApiRequest<Diary>>({ status: 'idle' })",
      flag: "요청 진행 여부를 '{{name}}' 불리언으로 두지 않는다. src/shared/api.ts의 ApiRequest<T>로 선언하고 request.status === 'loading'으로 읽는다.",
    },
  },
  create: (context) => {
    const isApiModule = isSourceFile(context, 'shared/api.ts');
    return {
      TSPropertySignature: (node) => {
        if (isApiModule) return;
        if (node.key.type !== 'Identifier' || node.key.name !== 'status')
          return;
        const type = node.typeAnnotation?.typeAnnotation;
        if (type?.type !== 'TSLiteralType' || type.literal.value !== 'loading')
          return;
        context.report({ node, messageId: 'redefine' });
      },
      VariableDeclarator: (node) => {
        if (node.id.type !== 'ArrayPattern') return;
        const [state] = node.id.elements;
        if (state?.type !== 'Identifier') return;
        if (!REQUEST_FLAG_NAME.test(state.name)) return;
        if (
          node.init?.type !== 'CallExpression' ||
          node.init.callee.type !== 'Identifier' ||
          node.init.callee.name !== 'useState'
        )
          return;
        context.report({
          node: state,
          messageId: 'flag',
          data: { name: state.name },
        });
      },
    };
  },
};

const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);

// fetch, window.fetch처럼 전역에서 바로 꺼낸 이름인지 확인한다.
const isGlobalReference = (node, name) =>
  (node.type === 'Identifier' && node.name === name) ||
  (node.type === 'MemberExpression' &&
    !node.computed &&
    node.object.type === 'Identifier' &&
    GLOBAL_OBJECTS.has(node.object.name) &&
    node.property.name === name);

export const noRawFetch = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      raw: 'fetch를 직접 부르지 않는다. 로그인이 필요한 요청은 authFetch, 로그인 없이도 되는 요청은 publicFetch를 쓴다. 둘 다 src/shared/auth.ts에 있다.',
    },
  },
  create: (context) => {
    if (isSourceFile(context, 'shared/auth.ts')) return {};
    return {
      CallExpression: (node) => {
        if (!isGlobalReference(node.callee, 'fetch')) return;
        context.report({ node: node.callee, messageId: 'raw' });
      },
    };
  },
};

const REQUEST_FUNCTIONS = new Set(['authFetch', 'publicFetch']);
// 컴포넌트(.tsx)와 Hook(use로 시작하는 파일).
const UI_FILE = /\.tsx$|(^|[\\/])use[A-Z][^\\/]*\.ts$/;

export const requestOutsideUi = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      inUi: '컴포넌트와 Hook 파일에서 {{name}}를 직접 부르지 않는다. 요청과 응답 타입 가드를 담은 함수를 따로 만든다. 여러 페이지가 쓰면 src/domain/<도메인>/에, 한 페이지만 쓰면 그 페이지 폴더의 .ts 파일에 둔다.',
    },
  },
  create: (context) => {
    if (!UI_FILE.test(context.filename)) return {};
    return {
      CallExpression: (node) => {
        if (node.callee.type !== 'Identifier') return;
        if (!REQUEST_FUNCTIONS.has(node.callee.name)) return;
        context.report({
          node: node.callee,
          messageId: 'inUi',
          data: { name: node.callee.name },
        });
      },
    };
  },
};

const STORAGE_KEY_SUFFIXES = {
  localStorage: '_LOCAL_STORAGE_KEY',
  sessionStorage: '_SESSION_STORAGE_KEY',
};
const STORAGE_METHODS = new Set(['getItem', 'setItem', 'removeItem']);
// harudle.영역.이름. 각 마디는 소문자 kebab-case다.
const STORAGE_KEY_VALUE = /^harudle(\.[a-z0-9]+(-[a-z0-9]+)*){2,}$/;

export const storageKeyNaming = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          legacyValues: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      constant:
        "{{storage}}의 키는 이름이 {{suffix}}로 끝나는 상수로 넘긴다. 예: const DIARY_DRAFT{{suffix}} = 'harudle.diary.draft'; 여러 파일이 쓰는 키는 src/shared/constants.ts에 둔다.",
      value:
        "저장소 키 값은 'harudle.영역.이름' 형식의 문자열로 적는다. 각 마디는 소문자 kebab-case다. 예: 'harudle.guest-trial.diary-id'. 이미 배포된 키는 값을 바꾸지 않는다. 사용자 브라우저에 저장된 값을 못 읽게 된다.",
    },
  },
  create: (context) => {
    // 형식을 정하기 전에 배포된 키. 값을 바꾸면 사용자 브라우저에 저장된 값을 못 읽는다.
    const legacyValues = new Set(context.options[0]?.legacyValues);
    return {
      CallExpression: (node) => {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || callee.computed) return;
        if (!STORAGE_METHODS.has(callee.property.name)) return;
        const storage = Object.keys(STORAGE_KEY_SUFFIXES).find((name) =>
          isGlobalReference(callee.object, name),
        );
        if (!storage) return;
        const suffix = STORAGE_KEY_SUFFIXES[storage];
        const [key] = node.arguments;
        if (key?.type === 'Identifier' && key.name.endsWith(suffix)) return;
        context.report({
          node: key ?? node,
          messageId: 'constant',
          data: { storage, suffix },
        });
      },
      VariableDeclarator: (node) => {
        if (node.id.type !== 'Identifier') return;
        const isStorageKey = Object.values(STORAGE_KEY_SUFFIXES).some(
          (suffix) => node.id.name.endsWith(suffix),
        );
        if (!isStorageKey) return;
        const isValid =
          node.init?.type === 'Literal' &&
          typeof node.init.value === 'string' &&
          (STORAGE_KEY_VALUE.test(node.init.value) ||
            legacyValues.has(node.init.value));
        if (isValid) return;
        context.report({ node: node.init ?? node.id, messageId: 'value' });
      },
    };
  },
};

const OBSERVERS = new Set([
  'ResizeObserver',
  'IntersectionObserver',
  'MutationObserver',
]);

export const noUnreviewedObserver = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      observer:
        '{{name}}를 쓰기 전에 CSS나 기존 이벤트로 풀 수 있는지 먼저 검토한다. 꼭 필요하면 이 줄의 규칙을 끄고, 다른 방법 대신 {{name}}를 쓴 이유를 주석에 적는다.',
    },
  },
  create: (context) => ({
    NewExpression: (node) => {
      if (node.callee.type !== 'Identifier') return;
      if (!OBSERVERS.has(node.callee.name)) return;
      context.report({
        node,
        messageId: 'observer',
        data: { name: node.callee.name },
      });
    },
  }),
};
