import { css } from '@emotion/react';
import { useRef } from 'react';
import { theme } from '../styles/theme';
import { useLocation, useNavigate } from 'react-router';
import type { BottomSheetHandle } from './BottomSheet';
import NeedLoginBottomSheet from './NeedLoginBottomSheet';
import { NEED_LOGIN_COPY } from './needLoginCopy';
import type { NavigationItem } from './BottomNavigation';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from './constants';

interface BottomNavigationItemProps extends NavigationItem {
  readonly onActiveTabReselect?: () => void;
}

const BottomNavigationItem = ({
  path,
  iconSrc,
  label,
  iconSize,
  state,
  onActiveTabReselect,
}: BottomNavigationItemProps) => {
  const { pathname: nowPath } = useLocation();
  const navigate = useNavigate();
  const loginSheetRef = useRef<BottomSheetHandle>(null);

  const isActive = nowPath === path;

  const handleClick = (): void => {
    if (isActive && onActiveTabReselect) {
      onActiveTabReselect();
      return;
    }

    if (
      (path === '/album' || path === '/mypage') &&
      localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) === null
    ) {
      loginSheetRef.current?.open();
      return;
    }
    void navigate(path, { state });
  };

  return (
    <>
      <button
        type="button"
        css={buttonStyle}
        aria-current={isActive ? 'page' : undefined}
        onClick={handleClick}
      >
        <span css={iconStyle(iconSrc, isActive, iconSize)} />
        <span css={labelStyle(isActive)}>{label}</span>
      </button>
      <NeedLoginBottomSheet
        ref={loginSheetRef}
        description={NEED_LOGIN_COPY.navigationDescription}
      />
    </>
  );
};

export default BottomNavigationItem;

const buttonStyle = css`
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  height: 100%;
  border: none;
  background: none;
  cursor: pointer;

  &:active {
    background-color: ${theme.colors.background.navigationPressed};
  }
`;

const iconStyle = (icon: string, isActive: boolean, size?: number) => {
  const maskSize = size === undefined ? 'contain' : `${size}px`;
  return css`
    display: block;
    width: 24px;
    height: 24px;
    background-color: ${isActive ? theme.colors.foreground.brand : theme.colors.foreground.neutralMuted};
    -webkit-mask: url(${icon}) center / ${maskSize} no-repeat;
    mask: url(${icon}) center / ${maskSize} no-repeat;
  `;
};

const labelStyle = (isActive: boolean) => css`
  color: ${isActive ? theme.colors.foreground.brand : theme.colors.foreground.neutralMuted};
`;
