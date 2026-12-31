import { APP_DOWNLOAD_SHEET_SHOWN_AT_LOCAL_STORAGE_KEY } from './constants';

const SHOW_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

// 저장소를 읽을 수 없는 환경에서는 매번 뜨지 않도록 보여주지 않는다.
export const canShowAppDownloadSheet = (now: number = Date.now()): boolean => {
  try {
    const shownAt = Number(
      localStorage.getItem(APP_DOWNLOAD_SHEET_SHOWN_AT_LOCAL_STORAGE_KEY),
    );
    // 값이 깨졌으면 기록이 없는 것으로 본다.
    return !Number.isFinite(shownAt) || now - shownAt >= SHOW_INTERVAL_MS;
  } catch {
    return false;
  }
};

// 닫기, 설치, 이동 중 무엇을 하든 다음 주기까지 다시 보여주지 않도록 띄울 때 기록한다.
export const markAppDownloadSheetShown = (
  now: number = Date.now(),
): boolean => {
  try {
    localStorage.setItem(
      APP_DOWNLOAD_SHEET_SHOWN_AT_LOCAL_STORAGE_KEY,
      String(now),
    );
    return true;
  } catch {
    return false;
  }
};
