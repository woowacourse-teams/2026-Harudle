import { describe, expect, it } from '@jest/globals';
import { getAppStore } from './appStore';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('getAppStore 테스트', () => {
  it('iPhone이면 App Store를 반환한다', () => {
    expect(getAppStore(IPHONE_UA, 5)?.platform).toBe('ios');
  });

  it('데스크톱 사이트로 표시되는 iPad면 App Store를 반환한다', () => {
    expect(getAppStore(IPAD_DESKTOP_UA, 5)?.platform).toBe('ios');
  });

  it('Android면 Google Play를 반환한다', () => {
    expect(getAppStore(ANDROID_UA, 5)?.platform).toBe('android');
  });

  it('터치를 지원하지 않는 Mac이면 null을 반환한다', () => {
    expect(getAppStore(IPAD_DESKTOP_UA, 0)).toBeNull();
  });

  it('데스크톱이면 null을 반환한다', () => {
    expect(getAppStore(DESKTOP_UA, 0)).toBeNull();
  });
});
