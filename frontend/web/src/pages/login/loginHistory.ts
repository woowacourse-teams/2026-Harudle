import { isRecord } from '../../shared/utils';
import {
  HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY,
  HAS_EVER_LOGGED_IN_LOCAL_STORAGE_KEY,
} from '../../shared/constants';

export type LoginProvider = 'kakao' | 'google' | 'apple';

export const LOGIN_PROVIDER_LABELS = {
  kakao: '카카오',
  google: 'Google',
  apple: 'Apple',
} as const;

const LAST_LOGIN_PROVIDER_LOCAL_STORAGE_KEY = 'harudle.last-login-provider';
const LOGIN_ATTEMPT_PROVIDER_SESSION_STORAGE_KEY =
  'harudle.login-attempt-provider';

const isLoginProvider = (value: unknown): value is LoginProvider =>
  value === 'kakao' || value === 'google' || value === 'apple';

export const getLastSuccessfulLoginProvider = (): LoginProvider | null => {
  try {
    const value: unknown = localStorage.getItem(
      LAST_LOGIN_PROVIDER_LOCAL_STORAGE_KEY,
    );
    return isLoginProvider(value) ? value : null;
  } catch {
    return null;
  }
};

export const getLoginAttemptProvider = (): LoginProvider | null => {
  try {
    const value: unknown = sessionStorage.getItem(
      LOGIN_ATTEMPT_PROVIDER_SESSION_STORAGE_KEY,
    );
    return isLoginProvider(value) ? value : null;
  } catch {
    return null;
  }
};

export const setLoginAttemptProvider = (provider: LoginProvider): void => {
  try {
    sessionStorage.setItem(
      LOGIN_ATTEMPT_PROVIDER_SESSION_STORAGE_KEY,
      provider,
    );
  } catch {
    // 로그인 방법을 기억하지 못해도 인증은 진행한다.
  }
};

export const clearLoginAttemptProvider = (): void => {
  try {
    sessionStorage.removeItem(LOGIN_ATTEMPT_PROVIDER_SESSION_STORAGE_KEY);
  } catch {
    // 저장소 사용이 제한돼도 로그인 화면을 표시한다.
  }
};

export const rememberSuccessfulLogin = (
  provider: LoginProvider | null,
): void => {
  try {
    localStorage.setItem(HAS_EVER_LOGGED_IN_LOCAL_STORAGE_KEY, 'true');
    localStorage.setItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY, 'true');
    if (provider !== null)
      localStorage.setItem(LAST_LOGIN_PROVIDER_LOCAL_STORAGE_KEY, provider);
  } catch {
    // 로그인 이력 저장 실패가 인증 성공을 실패로 바꾸지 않게 한다.
  }
  clearLoginAttemptProvider();
};

const LOGIN_RETURN_PATH_LOCAL_STORAGE_KEY = 'harudle.login-return-path';
const RETURN_PATH_TTL_MS = 30 * 60_000;

// 로그인을 시작한 화면이 같은 사이트 안의 경로를 남기면 로그인 뒤 그 화면으로 돌아간다.
// 카카오 로그인이 새 탭에서 끝나도 찾도록 localStorage에 두고, 30분 안에 돌아오지 않으면 버린다.
export const rememberLoginReturnPath = (
  path: string,
  now: number = Date.now(),
): void => {
  try {
    localStorage.setItem(
      LOGIN_RETURN_PATH_LOCAL_STORAGE_KEY,
      JSON.stringify({ path, expiresAt: now + RETURN_PATH_TTL_MS }),
    );
  } catch {
    // 돌아갈 경로를 남기지 못하면 로그인 뒤 홈으로 간다.
  }
};

export const takeLoginReturnPath = (now: number = Date.now()): string => {
  try {
    const raw = localStorage.getItem(LOGIN_RETURN_PATH_LOCAL_STORAGE_KEY);
    localStorage.removeItem(LOGIN_RETURN_PATH_LOCAL_STORAGE_KEY);
    const saved: unknown = raw === null ? null : JSON.parse(raw);
    if (
      !isRecord(saved) ||
      typeof saved.path !== 'string' ||
      typeof saved.expiresAt !== 'number' ||
      saved.expiresAt <= now ||
      !saved.path.startsWith('/')
    )
      return '/';
    const url = new URL(saved.path, window.location.origin);
    return url.origin === window.location.origin
      ? `${url.pathname}${url.search}${url.hash}`
      : '/';
  } catch {
    return '/';
  }
};
