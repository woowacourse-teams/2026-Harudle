export const APP_DOWNLOAD_COPY = {
  title: '새 네컷만화 소식을 앱으로 받아보세요',
  description: '피드에 새 네컷만화가 올라오면\n앱 알림으로 알려드려요.',
  downloadAction: {
    ios: 'App Store에서 받기',
    android: 'Google Play에서 받기',
  },
  continueOnWebAction: '웹에서 계속 보기',
} as const;

export const DESKTOP_APP_DOWNLOAD_COPY = {
  title: '하루들, 앱으로 더 편하게',
  description:
    "휴대폰으로 QR 코드를 스캔하거나\n스토어에서 '하루들'을 검색해 보세요.",
} as const;
