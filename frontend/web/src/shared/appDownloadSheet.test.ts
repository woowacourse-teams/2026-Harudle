import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  canShowAppDownloadSheet,
  markAppDownloadSheetShown,
} from './appDownloadSheet';
import { APP_DOWNLOAD_SHEET_SHOWN_AT_LOCAL_STORAGE_KEY } from './constants';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 30);

afterEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});

describe('canShowAppDownloadSheet 테스트', () => {
  it('보여준 기록이 없으면 보여준다', () => {
    expect(canShowAppDownloadSheet(NOW)).toBe(true);
  });

  it('보여준 지 7일이 지나지 않았으면 보여주지 않는다', () => {
    markAppDownloadSheetShown(NOW - 7 * DAY_MS + 1);
    expect(canShowAppDownloadSheet(NOW)).toBe(false);
  });

  it('보여준 지 7일이 지났으면 다시 보여준다', () => {
    markAppDownloadSheetShown(NOW - 7 * DAY_MS);
    expect(canShowAppDownloadSheet(NOW)).toBe(true);
  });

  it('저장된 값이 숫자가 아니면 보여준다', () => {
    localStorage.setItem(
      APP_DOWNLOAD_SHEET_SHOWN_AT_LOCAL_STORAGE_KEY,
      'broken',
    );
    expect(canShowAppDownloadSheet(NOW)).toBe(true);
  });

  it('저장소를 읽을 수 없으면 보여주지 않는다', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(canShowAppDownloadSheet(NOW)).toBe(false);
  });
});

describe('markAppDownloadSheetShown 테스트', () => {
  it('저장소에 쓸 수 없으면 false를 반환한다', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(markAppDownloadSheetShown(NOW)).toBe(false);
  });
});
