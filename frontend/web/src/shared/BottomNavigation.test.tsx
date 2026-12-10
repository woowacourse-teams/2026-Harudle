import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SearchEntryAssignment } from '../posthog/searchEntryExperiment';
import BottomNavigation from './BottomNavigation';

const mockNavigate = jest.fn();
let mockPathname = '/';
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: mockPathname }),
}));
let mockSearchEntry: SearchEntryAssignment = {
  status: 'assigned',
  group: 'header',
};
jest.mock('../posthog/searchEntryExperiment', () => ({
  useSearchEntryAssignment: (): SearchEntryAssignment => mockSearchEntry,
  useSearchEntryExposure: (): void => {},
}));
jest.mock('../assets/icons/home.svg', () => 'home.svg');
jest.mock('../assets/icons/search.svg', () => 'search.svg');
jest.mock('../assets/icons/four-cut-album.svg', () => 'four-cut-album.svg');
jest.mock('../assets/icons/settings-account.svg', () => 'settings-account.svg');
jest.mock('../assets/icons/kakao.svg', () => 'kakao.svg');
jest.mock(
  '../assets/icons/bottom-sheet-close.svg',
  () => 'bottom-sheet-close.svg',
);

beforeEach(() => {
  localStorage.removeItem('harudle.has-completed-oauth');
  mockNavigate.mockClear();
  mockPathname = '/';
  mockSearchEntry = { status: 'assigned', group: 'header' };
});
afterEach(() => {
  localStorage.removeItem('harudle.has-completed-oauth');
});

const prepareDialogs = (): void => {
  document.querySelectorAll('dialog').forEach((dialog) => {
    Object.defineProperties(dialog, {
      showModal: { value: () => dialog.setAttribute('open', '') },
      close: { value: () => dialog.removeAttribute('open') },
    });
  });
};

describe('하단 메뉴의 로그인 안내', () => {
  it.each(['네컷 모아보기', '프로필'])(
    '비로그인 사용자가 %s을 누르면 이동 없이 안내하고 둘러보기로 닫는다',
    async (label) => {
      const user = userEvent.setup();
      render(<BottomNavigation />);
      prepareDialogs();
      await user.click(screen.getByRole('button', { name: label }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('open');
      expect(dialog).toHaveTextContent('이 기능을 이용하려면 로그인해 주세요.');
      expect(mockNavigate).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: '계속 둘러보기' }));
      expect(dialog).not.toHaveAttribute('open');
      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );

  it('안내 시트에서 로그인 버튼을 누르면 로그인 페이지로 이동한다', async () => {
    const user = userEvent.setup();
    render(<BottomNavigation />);
    prepareDialogs();
    await user.click(screen.getByRole('button', { name: '프로필' }));
    const dialog = screen.getByRole('dialog');
    await user.click(screen.getByRole('button', { name: '로그인하기' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(mockNavigate).toHaveBeenCalledWith('/login');
  });

  it('홈은 비로그인 상태에서도 이동한다', async () => {
    const user = userEvent.setup();
    render(<BottomNavigation />);
    await user.click(screen.getByRole('button', { name: '홈' }));
    expect(mockNavigate).toHaveBeenCalledWith('/', { state: undefined });
  });

  it.each([
    { label: '네컷 모아보기', path: '/album' },
    { label: '프로필', path: '/mypage' },
  ])('로그인 완료 표시가 있으면 $label로 이동한다', async ({ label, path }) => {
    localStorage.setItem('harudle.has-completed-oauth', 'true');
    const user = userEvent.setup();
    render(<BottomNavigation />);
    await user.click(screen.getByRole('button', { name: label }));
    expect(mockNavigate).toHaveBeenCalledWith(path, { state: undefined });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('검색 진입점 실험의 하단 탭', () => {
  const getTabLabels = (): string[] =>
    screen
      .getAllByRole('button')
      .map((button): string => button.textContent ?? '');

  it('A안은 홈, 네컷 모아보기, 프로필 3개 탭만 보여준다', () => {
    render(<BottomNavigation />);

    expect(getTabLabels()).toEqual(['홈', '네컷 모아보기', '프로필']);
  });

  it('B안은 홈, 네컷 모아보기, 검색, 프로필 순서로 4개 탭을 보여준다', () => {
    mockSearchEntry = { status: 'assigned', group: 'tab' };
    render(<BottomNavigation />);

    expect(getTabLabels()).toEqual(['홈', '네컷 모아보기', '검색', '프로필']);
  });

  it('B안의 검색 탭은 로그인 없이 검색 화면으로 가고 탭 진입을 알린다', async () => {
    mockSearchEntry = { status: 'assigned', group: 'tab' };
    const user = userEvent.setup();
    render(<BottomNavigation />);

    await user.click(screen.getByRole('button', { name: '검색' }));

    expect(mockNavigate).toHaveBeenCalledWith('/search', {
      state: { searchEntry: 'tab' },
    });
  });

  it('검색 화면에서는 B안의 검색 탭을 현재 화면으로 표시한다', () => {
    mockSearchEntry = { status: 'assigned', group: 'tab' };
    mockPathname = '/search';
    render(<BottomNavigation />);

    expect(screen.getByRole('button', { name: '검색' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: '홈' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('그룹을 받기 전에는 탭 개수가 드러나지 않게 탭 없이 그린다', () => {
    mockSearchEntry = { status: 'pending' };
    render(<BottomNavigation />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('지금 화면의 탭을 다시 누를 때', () => {
  it('화면이 넘긴 동작을 실행하고 같은 화면으로 다시 이동하지 않는다', async () => {
    const user = userEvent.setup();
    const onActiveTabReselect = jest.fn();
    render(<BottomNavigation onActiveTabReselect={onActiveTabReselect} />);

    await user.click(screen.getByRole('button', { name: '홈' }));

    expect(onActiveTabReselect).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('다른 탭을 누르면 동작을 실행하지 않고 그 화면으로 이동한다', async () => {
    const user = userEvent.setup();
    localStorage.setItem('harudle.has-completed-oauth', 'true');
    const onActiveTabReselect = jest.fn();
    render(<BottomNavigation onActiveTabReselect={onActiveTabReselect} />);

    await user.click(screen.getByRole('button', { name: '네컷 모아보기' }));

    expect(onActiveTabReselect).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/album', { state: undefined });
  });

  it('동작을 넘기지 않은 화면은 지금처럼 그 탭으로 다시 이동한다', async () => {
    const user = userEvent.setup();
    render(<BottomNavigation />);

    await user.click(screen.getByRole('button', { name: '홈' }));

    expect(mockNavigate).toHaveBeenCalledWith('/', { state: undefined });
  });
});
