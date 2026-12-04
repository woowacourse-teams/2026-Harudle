import { describe, expect, it } from '@jest/globals';
import { PATCH_NOTES, compareAppVersion, isAppVersion } from './patchNotes';

describe('앱 버전 비교', () => {
  it('자릿수가 다른 버전을 숫자 순서로 비교한다', () => {
    expect(compareAppVersion('2.10.0', '2.9.0')).toBeGreaterThan(0);
    expect(compareAppVersion('2.9.9', '2.10.0')).toBeLessThan(0);
    expect(compareAppVersion('3.0.0', '2.99.99')).toBeGreaterThan(0);
  });

  it('같은 버전이면 0을 반환한다', () => {
    expect(compareAppVersion('2.11.0', '2.11.0')).toBe(0);
  });
});

describe('저장된 버전 값 검증', () => {
  it('x.y.z 형식의 문자열만 앱 버전으로 인정한다', () => {
    expect(isAppVersion('2.11.0')).toBe(true);
    expect(isAppVersion(null)).toBe(false);
    expect(isAppVersion('')).toBe(false);
    expect(isAppVersion('2.11')).toBe(false);
    expect(isAppVersion('v2.11.0')).toBe(false);
    expect(isAppVersion('2.11.0-beta')).toBe(false);
  });
});

describe('패치노트 데이터', () => {
  it('모든 항목이 올바른 버전과 한 개 이상의 소식을 가진다', () => {
    for (const note of PATCH_NOTES) {
      expect(isAppVersion(note.version)).toBe(true);
      expect(note.items.length).toBeGreaterThan(0);
    }
  });

  it('같은 버전을 두 번 적지 않는다', () => {
    const versions = PATCH_NOTES.map((note) => note.version);
    expect(new Set(versions).size).toBe(versions.length);
  });
});
