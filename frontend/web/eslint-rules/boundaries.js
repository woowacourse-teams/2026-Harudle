import path from 'node:path';
import { getSourceSegments } from './paths.js';

// 서비스 화면과 같은 기준으로 관리하지 않는 코드. frontend/AGENTS.md의 Decision boundaries와 맞춘다.
const NON_PRECEDENT_AREAS = new Set([
  'pages/landing',
  'pages/admin',
  'mocks',
  'events',
]);
// 라우트와 목 서버를 조립하는 파일은 모든 영역을 불러온다.
const COMPOSITION_ROOTS = new Set(['App.tsx', 'main.tsx']);

// ['pages', 'feed', 'FeedPage.tsx'] → 'pages/feed', ['shared', 'api.ts'] → 'shared'
const toArea = (segments) =>
  segments[0] === 'pages' ? segments.slice(0, 2).join('/') : segments[0];

export const importBoundaries = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      nonPrecedent:
        "'{{target}}'의 코드를 서비스 화면에서 가져오지 않는다. 이 영역은 서비스 화면과 같은 기준으로 관리하지 않는다. 함께 쓸 코드는 domain/ 또는 shared/로 옮긴다.",
      crossPage:
        "다른 페이지 '{{target}}'의 코드를 직접 가져오지 않는다. 두 페이지가 같은 책임으로 쓰는 코드는 domain/ 또는 shared/로 옮긴다.",
      upward:
        "{{area}}/는 페이지에 결합하지 않는다. '{{target}}'의 코드를 가져오지 않는다.",
    },
  },
  create: (context) => {
    const segments = getSourceSegments(context.cwd, context.filename);
    if (!segments || COMPOSITION_ROOTS.has(segments.join('/'))) return {};
    const area = toArea(segments);

    const check = (node) => {
      const source = node.source?.value;
      if (typeof source !== 'string' || !source.startsWith('.')) return;
      const importedSegments = getSourceSegments(
        context.cwd,
        path.resolve(path.dirname(context.filename), source),
      );
      if (!importedSegments) return;
      const target = toArea(importedSegments);
      if (target === area) return;

      const report = (messageId) =>
        context.report({
          node: node.source,
          messageId,
          data: { area, target },
        });
      if (NON_PRECEDENT_AREAS.has(target)) report('nonPrecedent');
      else if (!target.startsWith('pages/')) return;
      else if (area.startsWith('pages/')) report('crossPage');
      else if (area === 'shared' || area === 'domain') report('upward');
    };

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
    };
  },
};

export const pageFolderDepth = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      deep: "페이지 폴더 안의 하위 폴더는 1단계까지만 둔다. '{{folder}}'를 한 단계 위로 올린다.",
    },
  },
  create: (context) => ({
    Program: (node) => {
      const segments = getSourceSegments(context.cwd, context.filename);
      // pages/<page>/<하위 폴더>/<파일>까지가 1단계다.
      if (segments?.[0] !== 'pages' || segments.length <= 4) return;
      context.report({
        node,
        messageId: 'deep',
        data: { folder: segments.slice(0, -1).join('/') },
      });
    },
  }),
};
