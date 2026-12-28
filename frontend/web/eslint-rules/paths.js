import path from 'node:path';

// 'src/pages/feed/FeedPage.tsx' → ['pages', 'feed', 'FeedPage.tsx']. src 밖의 파일은 null이다.
export const getSourceSegments = (cwd, filename) => {
  const segments = path.relative(cwd, filename).split(path.sep);
  return segments[0] === 'src' ? segments.slice(1) : null;
};

export const isSourceFile = (context, sourcePath) =>
  getSourceSegments(context.cwd, context.filename)?.join('/') === sourcePath;
