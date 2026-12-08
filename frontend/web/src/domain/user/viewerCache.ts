import type { ProfileViewer } from './profile';

let viewerCache: ProfileViewer | null = null;

export const getViewerCache = (): ProfileViewer | null => viewerCache;

export const setViewerCache = (cache: ProfileViewer | null): void => {
  viewerCache = cache;
};
