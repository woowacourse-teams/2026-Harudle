import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, type MouseEvent, type ReactNode } from 'react';
import type { Feed } from '../../domain/feeds/feedList';
import type { FeedSearchState } from './useFeedSearch';
import SearchPage from './SearchPage';

interface MockLocation {
  readonly search: string;
  readonly state: unknown;
  readonly key: string;
}

let mockLocation: MockLocation;
let mockLocationCount = 0;
const mockNavigate = jest.fn();
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/search', ...mockLocation }),
  useSearchParams: () => [new URLSearchParams(mockLocation.search)],
  Link: ({
    to,
    onClick,
    children,
  }: {
    to: string;
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
    children: ReactNode;
  }) => (
    <a
      href={to}
      onClick={(event): void => {
        event.preventDefault();
        onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));

const mockTrack = jest.fn();
jest.mock('../../posthog/useAnalytics', () => ({
  useAnalytics: () => ({ track: mockTrack }),
}));

let mockFeedSearch: FeedSearchState;
jest.mock('./useFeedSearch', () => ({
  __esModule: true,
  default: (): FeedSearchState => mockFeedSearch,
}));

jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/icons/dismiss.svg', () => 'dismiss.svg');
jest.mock('../../assets/icons/search.svg', () => 'search.svg');
jest.mock('../../assets/icons/home.svg', () => 'home.svg');
jest.mock('../../assets/icons/four-cut-album.svg', () => 'album.svg');
jest.mock(
  '../../assets/icons/settings-account.svg',
  () => 'settings-account.svg',
);
jest.mock('../../assets/icons/kakao.svg', () => 'kakao.svg');
jest.mock(
  '../../assets/icons/bottom-sheet-close.svg',
  () => 'bottom-sheet-close.svg',
);
jest.mock(
  '../../assets/icons/feed-heart-filled.svg',
  () => 'feed-heart-filled.svg',
);

const createFeed = (id: string): Feed => ({
  id,
  author: {
    id: `author-${id}`,
    nickname: `작성자${id}`,
    profileImageUrl: '',
  },
  category: { id: 1, name: '일상' },
  imageUrl: `https://example.com/${id}.webp`,
  imageUrlExpiresAt: '2026-12-03T01:00:00Z',
  publishedAt: '2026-12-03T00:00:00Z',
  likeCount: 1,
  commentCount: 0,
  likedByMe: false,
  isMine: false,
  shareUrl: `https://harudle.com/feeds/${id}`,
});

const renderSearchPage = (
  entry: { readonly search?: string; readonly state?: unknown } = {},
): ReturnType<typeof render> => {
  mockLocationCount += 1;
  mockLocation = {
    search: entry.search ?? '',
    state: entry.state ?? null,
    key: `location-${mockLocationCount}`,
  };
  return render(
    <StrictMode>
      <SearchPage />
    </StrictMode>,
  );
};

const getSearchInput = (): HTMLElement => screen.getByRole('searchbox');

const trackedEvents = (name: string): unknown[][] =>
  mockTrack.mock.calls.filter(([event]): boolean => event === name);

beforeEach((): void => {
  mockTrack.mockReset();
  mockNavigate.mockReset();
  mockFeedSearch = {
    request: { status: 'idle' },
    retry: async (): Promise<void> => {},
  };
});

describe('검색 화면의 틀', (): void => {
  it('뒤로 가기 없이 하단 탭에서 검색을 선택된 탭으로 보여준다', (): void => {
    renderSearchPage();

    expect(
      screen.queryByRole('button', { name: '뒤로가기 아이콘' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: '검색',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });
});

describe('검색 화면 진입 이벤트', (): void => {
  it.each<[string, { search?: string; state?: unknown }, string]>([
    ['하단 검색 탭', { state: { searchEntry: 'tab' } }, 'tab'],
    ['주소 직접 입력', { search: '?q=고양이' }, 'other'],
  ])(
    '%s로 들어오면 진입 경로를 한 번 기록한다',
    (_case, entry, expected): void => {
      renderSearchPage(entry);

      expect(trackedEvents('search_screen_entered')).toEqual([
        ['search_screen_entered', { entry: expected }],
      ]);
    },
  );
});

describe('검색어 제출 이벤트', (): void => {
  it('Enter로 제출하면 제출 방법을 한 번 기록한다', async (): Promise<void> => {
    const user = userEvent.setup();
    renderSearchPage();

    await user.type(getSearchInput(), ' 고양이 {Enter}');

    expect(trackedEvents('search_query_submitted')).toEqual([
      [
        'search_query_submitted',
        {
          method: 'enter',
          query_length: 3,
        },
      ],
    ]);
  });

  it('추천 검색어를 누르면 칩 제출로 한 번 기록한다', async (): Promise<void> => {
    const user = userEvent.setup();
    renderSearchPage();
    const chip = within(
      screen.getByRole('list', { name: '추천 검색어' }),
    ).getAllByRole('button')[0];

    await user.click(chip);

    expect(trackedEvents('search_query_submitted')).toEqual([
      [
        'search_query_submitted',
        expect.objectContaining({
          method: 'chip',
          query_length: chip.textContent?.trim().length,
        }),
      ],
    ]);
  });

  it('검색어가 비어 있거나 공백뿐이면 기록하지 않는다', async (): Promise<void> => {
    const user = userEvent.setup();
    renderSearchPage();

    await user.type(getSearchInput(), '{Enter}');
    await user.type(getSearchInput(), '   {Enter}');

    expect(trackedEvents('search_query_submitted')).toHaveLength(0);
  });

  it('제출할 때마다 한 번씩 기록한다', async (): Promise<void> => {
    const user = userEvent.setup();
    renderSearchPage();

    await user.type(getSearchInput(), '고양이{Enter}');
    await user.clear(getSearchInput());
    await user.type(getSearchInput(), '강아지{Enter}');

    expect(trackedEvents('search_query_submitted')).toHaveLength(2);
  });
});

describe('검색 결과 클릭 이벤트', (): void => {
  it('누른 결과의 피드 ID와 1부터 센 위치를 기록한다', async (): Promise<void> => {
    mockFeedSearch = {
      request: {
        status: 'success',
        data: {
          items: [createFeed('a'), createFeed('b'), createFeed('c')],
          nextCursor: null,
          hasNext: false,
        },
      },
      retry: async (): Promise<void> => {},
    };
    const user = userEvent.setup();
    renderSearchPage({ search: '?q=고양이' });

    await user.click(
      within(screen.getByRole('list', { name: '검색 결과' })).getAllByRole(
        'link',
      )[1],
    );

    expect(trackedEvents('search_result_clicked')).toEqual([
      [
        'search_result_clicked',
        {
          feed_id: 'b',
          position: 2,
          result_count: 3,
        },
      ],
    ]);
  });
});

describe('같은 기록으로 다시 열린 검색 화면', (): void => {
  it('피드 상세에서 돌아와 같은 기록으로 열리면 진입을 다시 기록하지 않는다', (): void => {
    const { unmount } = renderSearchPage({ state: { searchEntry: 'tab' } });
    unmount();

    render(<SearchPage />);

    expect(trackedEvents('search_screen_entered')).toHaveLength(1);
  });

  it('검색어를 제출한 뒤 상세에 갔다가 돌아와도 진입을 다시 기록하지 않는다', (): void => {
    const { rerender, unmount } = renderSearchPage({
      state: { searchEntry: 'tab' },
    });
    mockLocation = { search: '?q=고양이', state: null, key: 'after-submit' };
    rerender(
      <StrictMode>
        <SearchPage />
      </StrictMode>,
    );
    unmount();

    render(<SearchPage />);

    expect(trackedEvents('search_screen_entered')).toHaveLength(1);
  });
});
