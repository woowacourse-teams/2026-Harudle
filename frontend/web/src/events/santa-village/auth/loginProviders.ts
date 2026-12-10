import { css, type SerializedStyles } from '@emotion/react';
import kakaoIcon from '../../../assets/icons/kakao-login.svg';
import googleIcon from '../../../assets/icons/google.png';
import appleIcon from '../../../assets/icons/apple.svg';
import { theme } from '../../../styles/theme';
import type { LoginProvider } from '../../../pages/login/loginHistory';

export const LOGIN_PROVIDERS = [
  { id: 'kakao', icon: kakaoIcon, label: '카카오로 계속하기' },
  { id: 'google', icon: googleIcon, label: 'Google로 계속하기' },
  { id: 'apple', icon: appleIcon, label: 'Apple로 계속하기' },
] as const;

// Google 로그인 단추는 Google Sans를 쓴다. 단추를 담는 화면에 함께 넣는다.
export const googleSansFontFace = css`
  @font-face {
    font-family: 'Google Sans';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url(${new URL('../../../assets/fonts/GoogleSans-Medium.ttf', import.meta.url).href})
      format('truetype');
  }
`;

// 공급자 기본 색상은 유지하고 최근 로그인 방법만 보라색 테두리로 표시한다.
export const loginButtonStyle = (
  provider: LoginProvider,
  isRecentLogin: boolean,
): SerializedStyles => css`
  position: relative;
  width: 100%;
  height: 48px;
  padding: 0 48px;
  overflow: hidden;
  border: 1px solid
    ${isRecentLogin ? theme.colors.stroke.brandStrong : provider === 'google' ? '#747775' : 'transparent'};
  border-radius: 12px;
  box-shadow: ${isRecentLogin ? `0 0 0 1px ${theme.colors.stroke.brandStrong}` : 'none'};
  background-color: ${provider === 'kakao' ? '#FEE500' : provider === 'apple' ? '#000000' : '#FFFFFF'};
  color: ${provider === 'apple' ? '#FFFFFF' : provider === 'google' ? '#1F1F1F' : 'rgb(0 0 0 / 85%)'};
  font-family:
    ${provider === 'google' ? "'Google Sans', " : ''}-apple-system,
    BlinkMacSystemFont, system-ui, sans-serif;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${theme.colors.stroke.focusRing};
    outline-offset: 3px;
  }
`;

export const providerIconStyle = (
  provider: LoginProvider,
): SerializedStyles => css`
  position: absolute;
  top: 50%;
  left: ${provider === 'apple' ? '9px' : '14px'};
  width: ${provider === 'apple' ? 'auto' : '24px'};
  height: ${provider === 'apple' ? '48px' : '24px'};
  transform: translateY(-50%);
`;
