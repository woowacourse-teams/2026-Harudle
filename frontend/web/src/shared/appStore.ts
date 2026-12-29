export type AppStorePlatform = 'ios' | 'android';

export interface AppStore {
  readonly platform: AppStorePlatform;
  readonly url: string;
}

// 주소를 바꾸면 assets/images/app-download-qr-*.svg의 QR 코드도 다시 만든다.
export const APP_STORES: Record<AppStorePlatform, AppStore> = {
  ios: { platform: 'ios', url: 'https://apps.apple.com/kr/app/id6827633489' },
  android: {
    platform: 'android',
    url: 'https://play.google.com/store/apps/details?id=com.harudle.app',
  },
};

// iPadOS는 데스크톱 사이트에서 Mac으로 표시될 수 있어 터치 지원 여부도 확인한다.
export const isIos = (userAgent: string, maxTouchPoints: number): boolean => {
  return (
    /iPad|iPhone|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  );
};

// 스토어 앱을 설치할 수 없는 환경이면 null을 반환한다.
export const getAppStore = (
  userAgent: string = navigator.userAgent,
  maxTouchPoints: number = navigator.maxTouchPoints,
): AppStore | null => {
  if (/Android/.test(userAgent)) {
    return APP_STORES.android;
  }

  if (isIos(userAgent, maxTouchPoints)) {
    return APP_STORES.ios;
  }

  return null;
};
