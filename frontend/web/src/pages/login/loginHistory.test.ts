import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  clearLoginAttemptProvider,
  getLastSuccessfulLoginProvider,
  getLoginAttemptProvider,
  rememberLoginReturnPath,
  rememberSuccessfulLogin,
  setLoginAttemptProvider,
  takeLoginReturnPath,
} from './loginHistory';

beforeEach((): void => {
  localStorage.clear();
  sessionStorage.clear();
  jest.restoreAllMocks();
});

describe('로그인 방법 기록', () => {
  it('버튼 선택과 실패 처리만으로는 최근 로그인 방법을 바꾸지 않는다', (): void => {
    rememberSuccessfulLogin('kakao');
    setLoginAttemptProvider('apple');
    expect(getLoginAttemptProvider()).toBe('apple');
    expect(getLastSuccessfulLoginProvider()).toBe('kakao');

    clearLoginAttemptProvider();
    expect(getLastSuccessfulLoginProvider()).toBe('kakao');
    expect(getLoginAttemptProvider()).toBeNull();
  });

  it('성공한 방법만 저장하고 진행 중인 기록은 지운다', (): void => {
    setLoginAttemptProvider('google');
    rememberSuccessfulLogin(getLoginAttemptProvider());

    expect(getLastSuccessfulLoginProvider()).toBe('google');
    expect(getLoginAttemptProvider()).toBeNull();
    expect(localStorage.getItem('harudle.has-completed-oauth')).toBe('true');
  });

  it('알 수 없는 저장값을 로그인 방법으로 사용하지 않는다', (): void => {
    localStorage.setItem('harudle.last-login-provider', 'unknown');
    sessionStorage.setItem('harudle.login-attempt-provider', '{}');
    expect(getLastSuccessfulLoginProvider()).toBeNull();
    expect(getLoginAttemptProvider()).toBeNull();
  });

  it('저장소가 막혀 있어도 로그인 성공 처리가 실패하지 않는다', (): void => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation((): never => {
      throw new Error('Storage blocked');
    });
    expect((): void => rememberSuccessfulLogin('apple')).not.toThrow();
  });
});

describe('로그인 뒤 돌아갈 경로', () => {
  it('남긴 경로로 한 번만 돌아간다', (): void => {
    rememberLoginReturnPath('/village/abc?from=share');
    expect(takeLoginReturnPath()).toBe('/village/abc?from=share');
    expect(takeLoginReturnPath()).toBe('/');
  });

  it('30분이 지난 경로는 버리고 홈으로 간다', (): void => {
    rememberLoginReturnPath('/village/abc', 0);
    expect(takeLoginReturnPath(30 * 60_000)).toBe('/');
    expect(localStorage.getItem('harudle.login-return-path')).toBeNull();
  });

  it('새 탭에서 로그인을 마쳐도 같은 브라우저에 남긴 경로로 돌아간다', (): void => {
    rememberLoginReturnPath('/village/abc', 0);
    sessionStorage.clear();
    expect(takeLoginReturnPath(29 * 60_000)).toBe('/village/abc');
  });

  it('다른 사이트로 가는 경로는 홈으로 바꾼다', (): void => {
    for (const path of [
      '//evil.example/x',
      'https://evil.example',
      '/\\evil.example',
    ]) {
      rememberLoginReturnPath(path);
      expect(takeLoginReturnPath()).toBe('/');
    }
  });
});
