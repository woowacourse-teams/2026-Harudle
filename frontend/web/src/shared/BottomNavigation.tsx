import { css } from '@emotion/react';
import fourCutAlbumIcon from '../assets/icons/four-cut-album.svg';
import homeIcon from '../assets/icons/home.svg';
import profileIcon from '../assets/icons/settings-account.svg';
import searchIcon from '../assets/icons/search.svg';
import {
  useSearchEntryAssignment,
  useSearchEntryExposure,
} from '../posthog/searchEntryExperiment';
import { theme } from '../styles/theme';
import BottomNavigationItem from './BottomNavigationItem';

export interface NavigationItem {
  readonly path: string;
  readonly iconSrc: string;
  readonly label: string;
  /** 아이콘 칸(24px) 안에 그릴 아이콘 크기. 없으면 칸을 채운다. */
  readonly iconSize?: number;
  readonly state?: unknown;
}

const homeItem: NavigationItem = { path: '/', iconSrc: homeIcon, label: '홈' };
const albumItem: NavigationItem = {
  path: '/album',
  iconSrc: fourCutAlbumIcon,
  label: '네컷 모아보기',
};
const searchItem: NavigationItem = {
  path: '/search',
  iconSrc: searchIcon,
  label: '검색',
  iconSize: 24,
  state: { searchEntry: 'tab' },
};
const myPageItem: NavigationItem = {
  path: '/mypage',
  iconSrc: profileIcon,
  label: '프로필',
};

interface BottomNavigationProps {
  readonly onActiveTabReselect?: () => void;
}

const BottomNavigation = ({ onActiveTabReselect }: BottomNavigationProps) => {
  const searchEntry = useSearchEntryAssignment();
  useSearchEntryExposure(searchEntry);

  // 그룹을 받기 전에는 탭 개수가 드러나지 않도록 칸 없는 막대 하나만 그린다.
  if (searchEntry.status === 'pending') {
    return (
      <div css={[bottomNavigationStyle, skeletonNavigationStyle]} aria-hidden>
        <span css={skeletonBarStyle} />
      </div>
    );
  }

  const navigationItemList: readonly NavigationItem[] =
    searchEntry.group === 'tab'
      ? [homeItem, albumItem, searchItem, myPageItem]
      : [homeItem, albumItem, myPageItem];

  return (
    <nav css={bottomNavigationStyle}>
      {navigationItemList.map((item) => (
        <BottomNavigationItem
          {...item}
          key={item.label}
          onActiveTabReselect={onActiveTabReselect}
        />
      ))}
    </nav>
  );
};

export default BottomNavigation;

const bottomNavigationStyle = css`
  display: flex;
  justify-content: space-around;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 64px;
  background-color: ${theme.colors.background.surface};
  box-shadow: 0 -1px 2px
    color-mix(in srgb, ${theme.colors.shadow.neutral} 4%, transparent);
`;

const skeletonNavigationStyle = css`
  align-items: center;
  padding-inline: 20px;
`;

const skeletonBarStyle = css`
  display: block;
  width: 100%;
  height: 24px;
  border-radius: 999px;
  background-color: ${theme.colors.background.neutralSubtle};
`;
