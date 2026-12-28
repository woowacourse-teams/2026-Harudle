// 팔레트는 서비스에서 사용되는 색상들을 관리하고, 컴포넌트에서는 아래의 역할에 맞는 색상 토큰을 사용합니다.
const palette = {
  white: '#FFFFFF',
  purple: {
    50: '#F5F3FA',
    200: '#DED8FF',
    500: '#8B6FE8',
    600: '#7355DA',
  },
  green: {
    50: '#EDF7F0',
    600: '#2F8A62',
  },
  gray: {
    50: '#FAFAFB',
    100: '#E8E6EB',
    400: '#AAA8B2',
    600: '#6F6B79',
    900: '#111118',
  },
  red: '#F15B5B',
  black: '#000000',
  // 카카오와 구글이 로그인 버튼 가이드에서 지정한 색.
  kakaoYellow: '#FEE500',
  googleGray: {
    600: '#747775',
    900: '#1F1F1F',
  },
} as const;

export const theme = {
  colors: {
    background: {
      backdrop: 'rgb(17 17 24 / 40%)',
      surface: palette.white,
      neutralSolid: palette.gray[900],
      neutralWeak: palette.gray[100],
      neutralSubtle: '#F5F4F7',
      criticalSolid: palette.red,
      brandSolid: palette.purple[500],
      brandStrong: palette.purple[600],
      brandWeak: '#F8F6FF',
      criticalWeak: '#FFF7F7',
      positiveWeak: palette.green[50],
      // 로그인 버튼의 색은 각 공급자의 디자인 가이드가 지정합니다. 임의로 바꾸지 않습니다.
      kakaoLogin: palette.kakaoYellow,
      googleLogin: palette.white,
      appleLogin: palette.black,
      scrollbarThumb: palette.gray[100],
      // 누르고 있는 동안의 배경. 하단 내비게이션과 목록 행은 따로 바꿀 수 있게 나눕니다.
      navigationPressed: palette.purple[50],
      listItemPressed: palette.gray[50],
      timelineMarker: palette.gray[400],
    },
    // 글자와 아이콘의 색상. 마스크 아이콘도 CSS 속성과 관계없이 전경입니다.
    foreground: {
      neutral: palette.gray[900],
      neutralMuted: palette.gray[600],
      brand: palette.purple[600],
      onBrand: palette.white,
      critical: palette.red,
      positive: palette.green[600],
      placeholder: '#8B8793',
      kakaoLogin: `color-mix(in srgb, ${palette.black} 85%, transparent)`,
      googleLogin: palette.googleGray[900],
      appleLogin: palette.white,
    },
    stroke: {
      // 같은 값이어도 외곽선과 구분선은 독립적으로 변경할 수 있습니다.
      outline: palette.gray[100],
      divider: palette.gray[100],
      brandSolid: palette.purple[500],
      brandStrong: palette.purple[600],
      brandWeak: '#EFEBFA',
      timeline: palette.purple[200],
      googleLogin: palette.googleGray[600],
      critical: palette.red,
      focusRing: 'rgb(115 85 218 / 35%)',
    },
    // 그림자와 사진 위에 덧입히는 어두운 색의 바탕색. color-mix로 투명도를 섞어 씁니다.
    shadow: {
      neutral: palette.gray[900],
      brand: palette.purple[600],
    },
  },
} as const;
