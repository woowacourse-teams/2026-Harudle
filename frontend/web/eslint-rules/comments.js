const DISABLE_DIRECTIVE = /^\s*eslint-disable(-next-line|-line)?\b/;
const HAS_REASON = /\s--\s+\S/;

export const eslintDisableReason = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      missing:
        '규칙을 끄는 이유를 같은 주석에 적는다. 예: // eslint-disable-next-line 규칙-이름 -- 이유',
    },
  },
  create: (context) => ({
    Program: () => {
      for (const comment of context.sourceCode.getAllComments()) {
        if (!DISABLE_DIRECTIVE.test(comment.value)) continue;
        if (HAS_REASON.test(comment.value)) continue;
        context.report({ loc: comment.loc, messageId: 'missing' });
      }
    },
  }),
};
