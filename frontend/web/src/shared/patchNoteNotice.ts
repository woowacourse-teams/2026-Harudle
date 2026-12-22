import {
  PATCH_NOTES,
  compareAppVersion,
  findLatestPatchNote,
  isAppVersion,
  type PatchNote,
} from '../domain/patch-notes/patchNotes';
import { PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY } from './constants';

// 저장소를 읽을 수 없는 환경에서는 매번 뜨지 않도록 보여주지 않는다.
export const findUnseenPatchNote = (
  appVersion: string = __APP_VERSION__,
  notes: readonly PatchNote[] = PATCH_NOTES,
): PatchNote | null => {
  const latest = findLatestPatchNote(appVersion, notes);
  if (!latest) return null;

  let seenVersion: string | null;
  try {
    seenVersion = localStorage.getItem(
      PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY,
    );
  } catch {
    return null;
  }

  // 기록이 없거나 깨졌으면 아직 보지 않은 것으로 본다.
  if (!isAppVersion(seenVersion)) return latest;
  return compareAppVersion(latest.version, seenVersion) > 0 ? latest : null;
};

export const markPatchNoteSeen = (
  appVersion: string = __APP_VERSION__,
): boolean => {
  try {
    localStorage.setItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY, appVersion);
    return true;
  } catch {
    return false;
  }
};
