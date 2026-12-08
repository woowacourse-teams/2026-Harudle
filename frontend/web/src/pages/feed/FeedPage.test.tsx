import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import type { CategoryListResponse } from '../../domain/category/categoryList';
import type { SearchEntryAssignment } from '../../posthog/searchEntryExperiment';
import FeedPage from './FeedPage';
import type useFeedList from './useFeedList';

const mockExecute = jest.fn<() => Promise<void>>();
const mockUseFeedList = jest.fn<typeof useFeedList>();
let mockFeedListState: ReturnType<typeof useFeedList>;
jest.mock('./useFeedList', () => ({
  __esModule: true,
  default: (...args: Parameters<typeof useFeedList>) =>
    mockUseFeedList(...args),
}));

const mockTrack = jest.fn();
let mockSearchParams = new URLSearchParams();
const mockSetSearchParams =
  jest.fn<(update: (previous: URLSearchParams) => URLSearchParams) => void>();

const mockNavigate = jest.fn();
jest.mock('react-router', () => ({
  Link: ({
    to,
    children,
  }: {
    readonly to: string;
    readonly children: ReactNode;
  }) => <a href={to}>{children}</a>,
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
}));
jest.mock('../../posthog/useAnalytics', () => ({
  useAnalytics: () => ({ track: mockTrack }),
}));
jest.mock('../../shared/BottomNavigationLayout', () => ({
  __esModule: true,
  default: ({
    children,
    headerRight,
  }: {
    children: ReactNode;
    headerRight: ReactNode;
  }) => (
    <div>
      <header>{headerRight}</header>
      {children}
    </div>
  ),
}));
let mockSearchEntry: SearchEntryAssignment = {
  status: 'assigned',
  group: 'header',
};
jest.mock('../../posthog/searchEntryExperiment', () => ({
  ...jest.requireActual<object>('../../posthog/searchEntryExperiment'),
  useSearchEntryAssignment: (): SearchEntryAssignment => mockSearchEntry,
}));
jest.mock('./FeedItemList', () => ({
  __esModule: true,
  default: ({
    onCategoryClick,
  }: {
    onCategoryClick: (categoryId: number, categoryName: string) => void;
  }) => (
    <button onClick={() => onCategoryClick(2, '우테코')}>카드 카테고리</button>
  ),
}));
jest.mock('./guest-trial/useGuestTrialExperiment', () => ({
  __esModule: true,
  default: () => ({
    isActive: false,
    onCreate: (): void => {},
    element: null,
  }),
}));
jest.mock('./FeedNotifications', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../assets/icons/feed-sort-down.svg', () => 'sort.svg');
jest.mock('../../assets/icons/autorenew.svg', () => 'retry.svg');
jest.mock('../../assets/icons/feed-refresh.svg', () => 'feed-refresh.svg');
jest.mock('../../assets/icons/plus.svg', () => 'plus.svg');
jest.mock('../../assets/icons/search.svg', () => 'search.svg');
jest.mock('../../assets/icons/kakao.svg', () => 'kakao.svg');
jest.mock('../../assets/icons/bottom-sheet-close.svg', () => 'close.svg');
jest.mock('../../domain/category/categoryList', () => ({
  getCategoryList: async (): Promise<CategoryListResponse> => [
    { id: 1, name: '일상', sortOrder: 0, active: true },
    { id: 2, name: '우테코', sortOrder: 1, active: true },
  ],
}));

beforeEach((): void => {
  mockSearchEntry = { status: 'assigned', group: 'header' };
  mockSearchParams = new URLSearchParams();
  mockFeedListState = {
    request: {
      status: 'success',
      data: { items: [], nextCursor: null, hasNext: false },
    },
    loadMoreRequest: { status: 'idle' },
    refreshRequest: { status: 'idle' },
    execute: mockExecute,
    loadMore: async (): Promise<void> => {},
    refresh: async (): Promise<void> => {},
    updateLike: (): void => {},
    removeFeedFromList: (): void => {},
  };
  mockUseFeedList.mockReturnValue(mockFeedListState);
  mockSetSearchParams.mockImplementation((update): void => {
    mockSearchParams = update(mockSearchParams);
  });
});

describe('피드 새로고침', (): void => {
  it('새로고침 버튼은 현재 필터의 execute를 호출하고 조회 중에는 비활성화된다', async (): Promise<void> => {
    mockSearchParams = new URLSearchParams('categoryId=2&sort=POPULAR');
    const user = userEvent.setup();
    const { rerender } = render(<FeedPage />);
    const button = screen.getByRole('button', { name: '' });

    await user.click(button);
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockUseFeedList).toHaveBeenLastCalledWith({
      categoryId: 2,
      sort: 'POPULAR',
    });
    expect(mockSetSearchParams).not.toHaveBeenCalled();

    mockUseFeedList.mockReturnValue({
      ...mockFeedListState,
      request: { status: 'loading' },
    });
    rerender(<FeedPage />);
    expect(button).toBeDisabled();
    await user.click(button);
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });
});

describe('클라이언트 카테고리 변경 이벤트', (): void => {
  it('필터 선택과 카드 카테고리 선택에 이전 ID와 선택한 이름을 기록한다', async (): Promise<void> => {
    const user = userEvent.setup();
    const { rerender } = render(<FeedPage />);
    await user.click(await screen.findByRole('button', { name: '일상' }));
    expect(mockTrack).toHaveBeenLastCalledWith('feed_category_changed', {
      feature: 'feed',
      operation: 'feed_category_change',
      previous_category_id: null,
      category_id: 1,
      category_name: '일상',
    });
    rerender(<FeedPage />);
    await user.click(screen.getByRole('button', { name: '카드 카테고리' }));
    expect(mockTrack).toHaveBeenLastCalledWith('feed_category_changed', {
      feature: 'feed',
      operation: 'feed_category_change',
      previous_category_id: 1,
      category_id: 2,
      category_name: '우테코',
    });
    rerender(<FeedPage />);
    await user.click(screen.getByRole('button', { name: '전체' }));
    expect(mockTrack).toHaveBeenLastCalledWith('feed_category_changed', {
      feature: 'feed',
      operation: 'feed_category_change',
      previous_category_id: 2,
      category_id: null,
      category_name: '전체',
    });
    expect(mockTrack).toHaveBeenCalledTimes(3);
  });

  it('초기 URL의 카테고리, 같은 카테고리 재선택과 정렬 변경은 변경 이벤트로 세지 않는다', async (): Promise<void> => {
    mockSearchParams = new URLSearchParams('categoryId=1');
    const user = userEvent.setup();
    render(<FeedPage />);
    await user.click(await screen.findByRole('button', { name: '일상' }));
    expect(mockSetSearchParams).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByRole('combobox'), 'POPULAR');
    expect(mockSetSearchParams).toHaveBeenCalledTimes(1);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});

describe('피드 헤더의 검색 진입점', (): void => {
  const getHeaderSearchButton = (): HTMLElement | null =>
    within(screen.getByRole('banner')).queryByRole('button', {
      name: '검색',
    });

  it('A안은 헤더의 검색 아이콘으로 피드에서 왔다는 표시와 함께 검색 화면에 간다', async (): Promise<void> => {
    const user = userEvent.setup();
    render(<FeedPage />);

    const button = getHeaderSearchButton();
    expect(button).toBeInTheDocument();
    await user.click(button as HTMLElement);

    expect(mockNavigate).toHaveBeenCalledWith('/search', {
      state: { fromFeed: true },
    });
  });

  it('제한 시간이 지나 A안으로 정해진 방문도 헤더 아이콘을 보여준다', (): void => {
    mockSearchEntry = { status: 'excluded', group: 'header' };
    render(<FeedPage />);

    expect(getHeaderSearchButton()).toBeInTheDocument();
  });

  it('B안은 헤더에 검색 아이콘을 두지 않는다', (): void => {
    mockSearchEntry = { status: 'assigned', group: 'tab' };
    render(<FeedPage />);

    expect(getHeaderSearchButton()).not.toBeInTheDocument();
  });

  it('그룹을 받기 전에는 검색 아이콘 대신 자리만 남긴다', (): void => {
    mockSearchEntry = { status: 'pending' };
    render(<FeedPage />);

    expect(getHeaderSearchButton()).not.toBeInTheDocument();
    expect(screen.getByRole('banner')).not.toBeEmptyDOMElement();
  });
});
