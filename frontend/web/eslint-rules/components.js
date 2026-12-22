const isComponentName = (name) => /^[A-Z]/.test(name);

const isFunction = (node) =>
  node?.type === 'ArrowFunctionExpression' ||
  node?.type === 'FunctionExpression';

export const namedFunctionReturnType = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      missing:
        "'{{name}}'의 반환 타입을 적는다. 반환값이 없으면 void, 비동기는 Promise<T>다. 컴포넌트와 인자로 바로 넘기는 콜백만 생략한다.",
    },
  },
  create: (context) => ({
    FunctionDeclaration: (node) => {
      if (!node.id || isComponentName(node.id.name) || node.returnType) return;
      context.report({
        node: node.id,
        messageId: 'missing',
        data: { name: node.id.name },
      });
    },
    VariableDeclarator: (node) => {
      if (node.id.type !== 'Identifier' || isComponentName(node.id.name))
        return;
      if (node.id.typeAnnotation || !isFunction(node.init)) return;
      if (node.init.returnType) return;
      context.report({
        node: node.id,
        messageId: 'missing',
        data: { name: node.id.name },
      });
    },
  }),
};

export const exportDefaultIdentifier = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      inline:
        '먼저 const로 선언하고, 그 아래에 `export default 이름;`을 따로 적는다.',
    },
  },
  create: (context) => ({
    ExportDefaultDeclaration: (node) => {
      if (node.declaration.type === 'Identifier') return;
      context.report({ node, messageId: 'inline' });
    },
  }),
};
