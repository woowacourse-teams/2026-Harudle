import { getSourceSegments, isSourceFile } from './paths.js';

const isCssTemplate = (node) =>
  node?.type === 'TaggedTemplateExpression' &&
  node.tag.type === 'Identifier' &&
  node.tag.name === 'css';

// const fooStyle = css`...` 또는 const fooStyle = (active) => css`...`
const isStyleDeclarator = (declarator) =>
  isCssTemplate(declarator.init) ||
  (declarator.init?.type === 'ArrowFunctionExpression' &&
    isCssTemplate(declarator.init.body));

export const emotionStyleDeclaration = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      nameSuffix:
        "스타일 변수 '{{name}}'의 이름은 Style로 끝낸다. 예: {{name}}Style",
      objectCall: '`css({ ... })` 대신 css 템플릿 리터럴(css`...`)로 선언한다.',
      inline: `JSX 안에서 스타일을 만들지 않는다. 컴포넌트 아래에 \`const 이름Style = css\`...\`\`로 선언하고 css={이름Style}로 넘긴다.`,
    },
  },
  create: (context) => ({
    VariableDeclarator: (node) => {
      if (node.id.type !== 'Identifier' || !isStyleDeclarator(node)) return;
      if (node.id.name.endsWith('Style')) return;
      context.report({
        node: node.id,
        messageId: 'nameSuffix',
        data: { name: node.id.name },
      });
    },
    CallExpression: (node) => {
      if (node.callee.type !== 'Identifier' || node.callee.name !== 'css')
        return;
      context.report({ node, messageId: 'objectCall' });
    },
    JSXAttribute: (node) => {
      if (node.name.name !== 'css') return;
      if (node.value?.type !== 'JSXExpressionContainer') return;
      const { expression } = node.value;
      if (!isCssTemplate(expression) && expression.type !== 'ObjectExpression')
        return;
      context.report({ node: expression, messageId: 'inline' });
    },
  }),
};

export const stylesBelowComponent = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      above: `스타일 선언 '{{name}}'을 \`export default\` 아래로 옮긴다. 컴포넌트의 렌더링 흐름을 먼저 읽게 한다.`,
    },
  },
  create: (context) => ({
    Program: (node) => {
      const exportIndex = node.body.findIndex(
        (statement) => statement.type === 'ExportDefaultDeclaration',
      );
      for (const statement of node.body.slice(0, Math.max(exportIndex, 0))) {
        if (statement.type !== 'VariableDeclaration') continue;
        for (const declarator of statement.declarations) {
          if (!isStyleDeclarator(declarator)) continue;
          context.report({
            node: declarator.id,
            messageId: 'above',
            data: { name: context.sourceCode.getText(declarator.id) },
          });
        }
      }
    },
  }),
};

const COLOR_LITERAL =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\)?/;
// css 선언의 값 자리에 적은 색 이름. 예: color: white;
const NAMED_COLOR = /:[^;{}]*\b(white|black)\b/;
// 문자열 전체가 색상 값인 경우. 예: '#FEE500', 'rgb(17 17 24 / 40%)'
const COLOR_STRING = new RegExp(`^\\s*(?:${COLOR_LITERAL.source})`);

export const themeColors = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      literal:
        "색상 값 '{{color}}'을 직접 적지 않는다. src/styles/theme.ts의 역할 토큰을 쓴다. 투명도가 필요하면 color-mix(in srgb, ${theme.colors.foreground.brand} 14%, transparent)처럼 토큰에 섞는다. 맞는 토큰이 없으면 theme.ts의 palette에 색을 추가하고 역할 토큰을 만든다.",
    },
  },
  create: (context) => {
    if (getSourceSegments(context.cwd, context.filename)?.[0] === 'styles')
      return {};
    const report = (node, color) =>
      context.report({ node, messageId: 'literal', data: { color } });
    return {
      TaggedTemplateExpression: (node) => {
        if (!isCssTemplate(node)) return;
        for (const quasi of node.quasi.quasis) {
          const { raw } = quasi.value;
          const color =
            COLOR_LITERAL.exec(raw)?.[0] ?? NAMED_COLOR.exec(raw)?.[1];
          if (color) report(quasi, color);
        }
      },
      Literal: (node) => {
        if (typeof node.value !== 'string') return;
        if (COLOR_STRING.test(node.value)) report(node, node.value);
      },
    };
  },
};

export const themePaletteReference = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      raw: '역할 토큰에 색상 값을 직접 적지 않는다. palette에 색을 먼저 추가하고 palette.이름으로 참조한다. 투명도는 `color-mix(in srgb, ${palette.gray[900]} 40%, transparent)`처럼 섞는다.',
    },
  },
  create: (context) => {
    if (!isSourceFile(context, 'styles/theme.ts')) return {};
    const report = (node) => {
      if (node.parent.value !== node) return;
      context.report({ node, messageId: 'raw' });
    };
    return {
      'VariableDeclarator[id.name="theme"] Property > Literal': (node) => {
        if (typeof node.value === 'string') report(node);
      },
      'VariableDeclarator[id.name="theme"] Property > TemplateLiteral': (
        node,
      ) => {
        if (node.expressions.length === 0) report(node);
      },
    };
  },
};
