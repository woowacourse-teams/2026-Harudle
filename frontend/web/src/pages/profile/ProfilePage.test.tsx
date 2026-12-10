import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import type { ComponentProps } from 'react';
import {
  getCharacters,
  type Character,
} from '../../domain/character/character';
import { getProfileViewer } from '../../domain/user/profile';
import { setUserFeedsCache } from '../../domain/feeds/userFeedsCache';
import { setViewerCache } from '../../domain/user/viewerCache';
import { setMemberProfileCache } from './memberProfileCache';
import ProfilePage from './ProfilePage';
import {
  getUserFeeds,
  getMemberProfile,
  getRelationships,
  ProfileUnavailableError,
  setFollowing,
  type CursorPage,
  type ProfileMember,
} from './profileApi';

interface MockLinkProps extends ComponentProps<'a'> {
  readonly to: string;
  readonly state?: unknown;
}

const mockNavigate = jest.fn();
const mockCaptureError = jest.fn();
jest.mock('react-router', () => ({
  Link: ({ to, state, children, 'aria-label': label }: MockLinkProps) => (
    <a
      href={to}
      aria-label={label}
      data-state={state === undefined ? undefined : JSON.stringify(state)}
    >
      {children}
    </a>
  ),
  useParams: () => ({ userId: 'member-1' }),
  useNavigate: () => mockNavigate,
  useLocation: () => ({ state: null, search: '' }),
  useSearchParams: () => {
    const { useState } = jest.requireActual<typeof import('react')>('react');
    return useState(() => new URLSearchParams());
  },
}));

jest.mock('../../posthog/useErrorTracking', () => ({
  useErrorTracking: () => ({ captureError: mockCaptureError }),
}));
jest.mock('../../shared/BottomNavigation', () => ({
  __esModule: true,
  // 하단 메뉴 자체는 따로 검사하고, 여기서는 지금 화면의 탭을 다시 누른 결과만 본다.
  default: ({
    onActiveTabReselect,
  }: {
    readonly onActiveTabReselect?: () => void;
  }) => (
    <nav aria-label="하단 메뉴">
      <button type="button" onClick={onActiveTabReselect}>
        프로필 탭
      </button>
    </nav>
  ),
}));
jest.mock('./ProfileEditModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../shared/ToastContext', () => ({
  useToastContext: () => ({ addToast: jest.fn() }),
}));
jest.mock('../../shared/DiaryImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../assets/images/profile-fallback.svg', () => 'fallback.svg');
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/images/harudle-logo.webp', () => 'logo.webp');
jest.mock(
  '../../assets/images/empty-person-and-dog.png',
  () => 'empty-person-and-dog.png',
);
jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock('../../assets/icons/settings.svg', () => 'settings.svg');
jest.mock('../../assets/icons/four-cut-album.svg', () => 'four-cut-album.svg');
jest.mock(
  '../../assets/icons/settings-character.svg',
  () => 'settings-character.svg',
);
jest.mock('../../assets/icons/check.svg', () => 'check.svg');
jest.mock('../../assets/icons/plus.svg', () => 'plus.svg');
jest.mock(
  '../../assets/icons/bottom-sheet-close.svg',
  () => 'bottom-sheet-close.svg',
);
jest.mock('../../assets/icons/chevron-right.svg', () => 'chevron-right.svg');
jest.mock('../../assets/icons/star.svg', () => 'star.svg');
jest.mock('../../assets/icons/two-people.svg', () => 'two-people.svg');
jest.mock('../../assets/icons/home.svg', () => 'home.svg');
jest.mock('../../assets/icons/heart.svg', () => 'heart.svg');
jest.mock('../../assets/icons/briefcase.svg', () => 'briefcase.svg');
jest.mock('../../assets/icons/paw.svg', () => 'paw.svg');
jest.mock('../../assets/icons/ellipsis.svg', () => 'ellipsis.svg');
jest.mock('../../domain/character/character', () => ({
  ...jest.requireActual<typeof import('../../domain/character/character')>(
    '../../domain/character/character',
  ),
  getCharacters: jest.fn(),
}));
jest.mock('../../domain/user/profile', () => ({
  ...jest.requireActual<typeof import('../../domain/user/profile')>(
    '../../domain/user/profile',
  ),
  getProfileViewer: jest.fn(),
}));
jest.mock('./profileApi', () => ({
  ...jest.requireActual<typeof import('./profileApi')>('./profileApi'),
  getUserFeeds: jest.fn(),
  getMemberProfile: jest.fn(),
  getRelationships: jest.fn(),
  setFollowing: jest.fn(),
}));

const empty = { items: [], hasNext: false, nextCursor: null } as const;
const baseMember = {
  id: 'member-1',
  nickname: '네오',
  profileImageUrl: '/profile-images/v1/1.png',
  profileImageUrlExpiresAt: null,
  isFollowing: false,
};

const memberProfile = { ...baseMember, followerCount: 1, followingCount: 2 };

const character = (
  overrides: Partial<Character> & Pick<Character, 'id' | 'name' | 'role'>,
): Character => ({
  aliases: [],
  appearance: null,
  appearanceStatus: 'NONE',
  appearanceNote: null,
  version: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

// JSDOM에 없는 dialog API를 보완한다.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: {
    configurable: true,
    value(this: HTMLDialogElement): void {
      this.setAttribute('open', '');
    },
  },
  close: {
    configurable: true,
    value(this: HTMLDialogElement): void {
      this.removeAttribute('open');
    },
  },
});

const relationshipDialog = (): HTMLElement => screen.getByRole('dialog');

beforeEach((): void => {
  // 프로필 캐시는 모듈 변수라 테스트마다 비워서 서로 영향을 주지 않게 한다.
  setViewerCache(null);
  setMemberProfileCache(null);
  setUserFeedsCache(null);
  localStorage.setItem('harudle.has-completed-oauth', 'true');
  jest.mocked(getProfileViewer).mockReset().mockResolvedValue({
    id: 'mine',
    hasPublicProfile: true,
    editableProfile: null,
  });
  jest
    .mocked(getMemberProfile)
    .mockReset()
    .mockResolvedValue({ ...baseMember, followerCount: 0, followingCount: 2 });
  jest.mocked(getUserFeeds).mockReset().mockResolvedValue(empty);
  jest.mocked(getRelationships).mockReset().mockResolvedValue(empty);
  jest.mocked(setFollowing).mockReset();
  jest.mocked(getCharacters).mockReset().mockResolvedValue([]);
});

describe('회원 프로필', (): void => {
  it.each(['/users/member-1', '/mypage'])(
    '비로그인 사용자가 %s에 직접 접근하면 로그인 안내를 표시한다',
    (entry) => {
      localStorage.removeItem('harudle.has-completed-oauth');
      render(<ProfilePage own={entry === '/mypage'} />);
      expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
        'href',
        '/login',
      );
      expect(
        screen.queryByRole('link', { name: '설정' }),
      ).not.toBeInTheDocument();
      expect(getProfileViewer).not.toHaveBeenCalled();
      expect(getMemberProfile).not.toHaveBeenCalled();
    },
  );

  it('내 공개 프로필이 준비되지 않은 회원도 다른 회원을 볼 수 있다', async () => {
    jest.mocked(getProfileViewer).mockResolvedValue({
      id: 'mine',
      hasPublicProfile: false,
      editableProfile: null,
    });
    render(<ProfilePage />);
    expect(await screen.findByRole('heading', { name: '네오' })).toBeVisible();
    expect(screen.getByRole('button', { name: '팔로우' })).toBeDisabled();
    expect(
      screen.getByText('공개 프로필이 준비되면 팔로우할 수 있어요.'),
    ).toBeVisible();
  });

  it('볼 수 없는 프로필이면 공개 정보와 추적 목록 요청을 노출하지 않는다', async () => {
    jest
      .mocked(getMemberProfile)
      .mockRejectedValue(new ProfileUnavailableError());
    render(<ProfilePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이 프로필을 볼 수 없어요.',
    );
    expect(
      screen.queryByRole('button', { name: '팔로우' }),
    ).not.toBeInTheDocument();
    expect(getUserFeeds).not.toHaveBeenCalled();
  });

  it('팔로우 실패 후 다시 시도할 수 있고 중복 제출 없이 서버 수치를 읽는다', async () => {
    const user = userEvent.setup();
    let finish: () => void = (): void => {};
    jest
      .mocked(setFollowing)
      .mockRejectedValueOnce(new Error('일시적 실패'))
      .mockImplementationOnce(
        (): Promise<void> =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 0,
        followingCount: 2,
      })
      .mockResolvedValueOnce({
        ...baseMember,
        isFollowing: true,
        followerCount: 3,
        followingCount: 2,
      });
    render(<ProfilePage />);
    const button = await screen.findByRole('button', {
      name: '팔로우',
    });
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '팔로우 상태를 바꾸지 못했어요.',
    );
    fireEvent.click(button);
    fireEvent.click(button);
    expect(setFollowing).toHaveBeenCalledTimes(2);
    expect(setFollowing).toHaveBeenLastCalledWith(
      'member-1',
      true,
      expect.any(AbortSignal),
    );
    expect(screen.getByRole('button', { name: '처리 중…' })).toBeDisabled();
    await act(async (): Promise<void> => finish());
    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: '팔로워 3' })).toBeVisible();
  });

  it('다른 계정으로 바뀌면 같은 회원의 프로필을 다시 조회한다', async () => {
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce(memberProfile)
      .mockResolvedValueOnce({ ...memberProfile, isFollowing: true });
    const { unmount } = render(<ProfilePage />);
    expect(await screen.findByRole('button', { name: '팔로우' })).toBeEnabled();
    unmount();

    setViewerCache(null);
    jest.mocked(getProfileViewer).mockResolvedValue({
      id: 'another-viewer',
      hasPublicProfile: true,
      editableProfile: null,
    });
    render(<ProfilePage />);

    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    expect(getMemberProfile).toHaveBeenCalledTimes(2);
  });

  it('팔로우 저장 뒤 다시 조회하기 전에 나가면 다음 방문에서 다시 조회한다', async () => {
    const user = userEvent.setup();
    jest.mocked(setFollowing).mockResolvedValue(undefined);
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce(memberProfile)
      .mockReturnValueOnce(new Promise((): void => {}))
      .mockResolvedValueOnce({ ...memberProfile, isFollowing: true });
    const { unmount } = render(<ProfilePage />);
    await user.click(await screen.findByRole('button', { name: '팔로우' }));
    expect(getMemberProfile).toHaveBeenCalledTimes(2);
    unmount();

    render(<ProfilePage />);

    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    expect(getMemberProfile).toHaveBeenCalledTimes(3);
  });

  it('팔로우 저장 후 프로필 재조회가 실패하면 오류 없이 이전 화면을 유지하고 다시 누를 수 있다', async () => {
    const user = userEvent.setup();
    jest.mocked(setFollowing).mockResolvedValue(undefined);
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 1,
        followingCount: 2,
      })
      .mockRejectedValueOnce(new Error('일시적 조회 오류'))
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 2,
        followingCount: 2,
        isFollowing: true,
      });
    render(<ProfilePage />);

    await user.click(await screen.findByRole('button', { name: '팔로우' }));

    expect(await screen.findByRole('button', { name: '팔로우' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '팔로워 1' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: '팔로우' }));

    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: '팔로워 2' })).toBeVisible();
    expect(setFollowing).toHaveBeenCalledTimes(2);
  });

  it('팔로우한 뒤 모달을 다시 열면 팔로워 목록을 처음부터 새로 불러온다', async () => {
    const user = userEvent.setup();
    jest.mocked(setFollowing).mockResolvedValue(undefined);
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 0,
        followingCount: 2,
      })
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 1,
        followingCount: 2,
        isFollowing: true,
      });
    jest
      .mocked(getRelationships)
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce({
        ...empty,
        items: [{ ...baseMember, id: 'mine', nickname: '내 계정' }],
      });
    render(<ProfilePage />);
    await user.click(await screen.findByRole('button', { name: '팔로워 0' }));
    expect(
      await within(relationshipDialog()).findByText('아직 팔로워가 없어요.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '닫기' }));

    await user.click(screen.getByRole('button', { name: '팔로우' }));
    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '팔로워 1' }));

    expect(
      await within(relationshipDialog()).findByRole('link', {
        name: '내 계정',
      }),
    ).toBeVisible();
    expect(getRelationships).toHaveBeenCalledTimes(2);
  });

  it('팔로우를 저장한 뒤 프로필을 볼 수 없게 되면 기존 목록을 숨긴다', async () => {
    const user = userEvent.setup();
    jest.mocked(setFollowing).mockResolvedValue(undefined);
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 0,
        followingCount: 2,
      })
      .mockRejectedValueOnce(new ProfileUnavailableError());
    render(<ProfilePage />);

    await user.click(await screen.findByRole('button', { name: '팔로우' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이 프로필을 볼 수 없어요.',
    );
    expect(
      screen.queryByRole('button', { name: '팔로잉 2' }),
    ).not.toBeInTheDocument();
  });

  it('목록을 바꾸면 이전 지연 응답이 새 목록에 섞이지 않는다', async () => {
    const user = userEvent.setup();
    let finish: (value: CursorPage<ProfileMember>) => void = (): void => {};
    jest.mocked(getRelationships).mockImplementation(({ list }) =>
      list === 'followers'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve({
            ...empty,
            items: [{ ...baseMember, id: 'followed', nickname: '팔로잉 멤버' }],
          }),
    );
    render(<ProfilePage />);
    await user.click(await screen.findByRole('button', { name: '팔로워 0' }));
    const oldRequest = jest.mocked(getRelationships).mock.calls[0];
    await user.click(
      within(relationshipDialog()).getByRole('button', { name: '팔로잉 2' }),
    );
    expect(oldRequest?.[0].signal?.aborted).toBe(true);
    expect(
      await screen.findByRole('link', { name: '팔로잉 멤버' }),
    ).toBeVisible();
    await act(async (): Promise<void> =>
      finish({
        ...empty,
        items: [{ ...baseMember, id: 'follower', nickname: '이전 탭 멤버' }],
      }),
    );
    expect(screen.queryByText('이전 탭 멤버')).not.toBeInTheDocument();
  });

  it('더 보기 실패 때 첫 페이지를 유지하고 같은 커서로 재시도한다', async () => {
    const user = userEvent.setup();
    jest
      .mocked(getRelationships)
      .mockResolvedValueOnce({
        items: [baseMember],
        hasNext: true,
        nextCursor: 'page-2',
      })
      .mockRejectedValueOnce(new Error('일시적 실패'))
      .mockResolvedValueOnce({
        ...empty,
        items: [{ ...baseMember, id: 'second', nickname: '두 번째 멤버' }],
      });
    render(<ProfilePage />);
    await user.click(await screen.findByRole('button', { name: '팔로잉 2' }));
    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    expect(
      await screen.findByText('다음 목록을 불러오지 못했어요.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: '네오' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(
      await screen.findByRole('link', { name: '두 번째 멤버' }),
    ).toBeVisible();
    expect(getRelationships).toHaveBeenLastCalledWith({
      userId: 'member-1',
      list: 'following',
      cursor: 'page-2',
      size: 20,
      signal: expect.any(AbortSignal),
    });
  });

  it('당겨서 새로고침하면 화면을 유지한 채 프로필 정보와 피드 목록을 함께 다시 받는다', async () => {
    jest
      .mocked(getMemberProfile)
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 0,
        followingCount: 2,
      })
      .mockResolvedValueOnce({
        ...baseMember,
        followerCount: 5,
        followingCount: 2,
      });
    render(<ProfilePage />);
    const heading = await screen.findByRole('heading', { name: '네오' });
    expect(
      await screen.findByRole('button', { name: '팔로워 0' }),
    ).toBeVisible();
    expect(getUserFeeds).toHaveBeenCalledTimes(1);

    fireEvent.touchStart(heading, { touches: [{ clientY: 0 }] });
    fireEvent.touchMove(heading, { touches: [{ clientY: 1 }] });
    fireEvent.touchMove(heading, { touches: [{ clientY: 201 }] });
    fireEvent.touchEnd(heading, { touches: [] });

    expect(screen.getByRole('heading', { name: '네오' })).toBeVisible();
    expect(
      await screen.findByRole('button', { name: '팔로워 5' }),
    ).toBeVisible();
    expect(getMemberProfile).toHaveBeenCalledTimes(2);
    expect(getUserFeeds).toHaveBeenCalledTimes(2);
    expect(jest.mocked(getUserFeeds).mock.calls[1][0]).not.toHaveProperty(
      'cursor',
    );
  });
});

describe('프로필 화면 구성', (): void => {
  it('내 프로필에서 프로필 탭을 다시 누르면 프로필과 공개 만화를 함께 다시 받는다', async () => {
    render(<ProfilePage own />);
    expect(
      await screen.findByRole('group', { name: '프로필 목록' }),
    ).toBeVisible();
    await waitFor((): void => {
      expect(getUserFeeds).toHaveBeenCalledTimes(1);
    });
    const profileCalls = jest.mocked(getMemberProfile).mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '프로필 탭' }));

    await waitFor((): void => {
      expect(getUserFeeds).toHaveBeenCalledTimes(2);
    });
    expect(getMemberProfile).toHaveBeenCalledTimes(profileCalls + 1);
    expect(screen.getByRole('group', { name: '프로필 목록' })).toBeVisible();
  });

  it('내 프로필만 하단 메뉴와 탭을 보여준다', async () => {
    const { unmount } = render(<ProfilePage own />);
    expect(
      await screen.findByRole('group', { name: '프로필 목록' }),
    ).toBeVisible();
    expect(screen.getByRole('navigation', { name: '하단 메뉴' })).toBeVisible();
    unmount();

    render(<ProfilePage />);
    expect(
      await screen.findByRole('heading', { name: '공개 만화' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('group', { name: '프로필 목록' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: '하단 메뉴' }),
    ).not.toBeInTheDocument();
  });

  it('내 프로필에 다시 들어오면 계정, 프로필, 피드를 다시 요청하지 않고 바로 보여준다', async () => {
    const { unmount } = render(<ProfilePage own />);
    expect(
      await screen.findByRole('group', { name: '프로필 목록' }),
    ).toBeVisible();
    unmount();

    render(<ProfilePage own />);
    expect(screen.getByRole('group', { name: '프로필 목록' })).toBeVisible();
    expect(getProfileViewer).toHaveBeenCalledTimes(1);
    expect(getMemberProfile).toHaveBeenCalledTimes(1);
    expect(getUserFeeds).toHaveBeenCalledTimes(1);
  });

  it('팔로워 수를 누르면 목록 모달을 열고 목록을 바꾸거나 닫을 수 있다', async () => {
    const user = userEvent.setup();
    jest
      .mocked(getRelationships)
      .mockImplementation(({ list }) =>
        Promise.resolve(
          list === 'followers'
            ? empty
            : { ...empty, items: [{ ...baseMember, nickname: '팔로잉 멤버' }] },
        ),
      );
    render(<ProfilePage />);

    await user.click(await screen.findByRole('button', { name: '팔로워 0' }));
    const dialog = relationshipDialog();
    expect(dialog).toHaveAttribute('open');
    expect(
      within(dialog).getByRole('button', { name: '팔로워 0' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      await within(dialog).findByText('아직 팔로워가 없어요.'),
    ).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: '팔로잉 2' }));
    expect(
      await within(dialog).findByRole('link', { name: '팔로잉 멤버' }),
    ).toHaveAttribute('href', '/users/member-1');

    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    expect(dialog).not.toHaveAttribute('open');
  });

  it('내 팔로잉 목록에는 팔로잉 표시를 붙이지 않는다', async () => {
    const user = userEvent.setup();
    jest.mocked(getRelationships).mockResolvedValue({
      ...empty,
      items: [{ ...baseMember, isFollowing: true }],
    });
    render(<ProfilePage own />);

    await user.click(await screen.findByRole('button', { name: '팔로잉 2' }));
    expect(
      await within(relationshipDialog()).findByRole('link', { name: '네오' }),
    ).toBeVisible();

    await user.click(
      within(relationshipDialog()).getByRole('button', { name: '팔로워 0' }),
    );
    expect(
      await within(relationshipDialog()).findByRole('link', {
        name: '네오 팔로잉',
      }),
    ).toBeVisible();
  });

  it('링크를 복사하면 복사됨을 보여주고 실패하면 다시 시도하도록 안내한다', async () => {
    const user = userEvent.setup();
    render(<ProfilePage />);

    await user.click(await screen.findByRole('button', { name: '링크 복사' }));
    expect(screen.getByRole('button', { name: '복사됨' })).toBeVisible();
    await expect(navigator.clipboard.readText()).resolves.toBe(
      `${window.location.origin}/users/member-1`,
    );

    jest
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('권한 없음'));
    await user.click(screen.getByRole('button', { name: '복사됨' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      '링크를 복사하지 못했어요. 다시 시도해 주세요.',
    );
    expect(screen.getByRole('button', { name: '링크 복사' })).toBeVisible();
    expect(mockCaptureError).toHaveBeenCalledWith(expect.any(Error), {
      feature: 'profile',
      operation: 'copy_link',
    });
  });
});

describe('내 프로필의 캐릭터 탭', (): void => {
  const openCharacters = async (): Promise<
    ReturnType<typeof userEvent.setup>
  > => {
    const user = userEvent.setup();
    render(<ProfilePage own />);
    await user.click(await screen.findByRole('button', { name: '캐릭터' }));
    return user;
  };

  it('등록한 캐릭터를 역할·별칭·외형 반영 상태와 함께 보여준다', async () => {
    jest.mocked(getCharacters).mockResolvedValue([
      character({
        id: 'lead',
        name: '지우',
        role: 'PROTAGONIST',
        aliases: ['나'],
      }),
      character({
        id: 'sister',
        name: '서윤',
        role: 'FAMILY',
        aliases: ['언니'],
        appearanceStatus: 'PENDING',
      }),
    ]);
    await openCharacters();

    expect(await screen.findByText('캐릭터 2/8')).toBeVisible();
    const leadCard = screen.getByRole('link', {
      name: '지우 · 나 (주인공) · 나',
    });
    expect(leadCard).toHaveAttribute('href', '/setting/characters/lead');
    expect(leadCard).toHaveAttribute(
      'data-state',
      JSON.stringify(FROM_APP_STATE),
    );
    expect(
      screen.getByRole('link', {
        name: '서윤 · 가족 · 언니 · 외형 반영 준비 중',
      }),
    ).toHaveTextContent('준비 중');
    const addLink = screen.getByRole('link', { name: '캐릭터 추가' });
    expect(addLink).toHaveAttribute('href', '/setting/characters/new');
    expect(addLink).toHaveAttribute(
      'data-state',
      JSON.stringify(FROM_APP_STATE),
    );
  });

  it('캐릭터가 8명이면 추가 버튼을 막는다', async () => {
    jest
      .mocked(getCharacters)
      .mockResolvedValue(
        Array.from({ length: 8 }, (_, index): Character =>
          character({ id: `c-${index}`, name: `친구${index}`, role: 'FRIEND' }),
        ),
      );
    await openCharacters();

    expect(
      await screen.findByRole('button', { name: '캐릭터 추가' }),
    ).toBeDisabled();
  });

  it('캐릭터가 없으면 주인공 등록으로 안내한다', async () => {
    const user = await openCharacters();

    expect(
      await screen.findByText('아직 등록한 캐릭터가 없어요'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '주인공 등록하기' }));
    expect(mockNavigate).toHaveBeenCalledWith('/setting/characters/new', {
      state: FROM_APP_STATE,
    });
  });

  it('불러오지 못하면 다시 불러올 수 있다', async () => {
    jest
      .mocked(getCharacters)
      .mockRejectedValueOnce(
        new Error('캐릭터를 불러오지 못했어요. 다시 시도해 주세요.'),
      )
      .mockResolvedValueOnce([
        character({ id: 'lead', name: '지우', role: 'PROTAGONIST' }),
      ]);
    const user = await openCharacters();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '캐릭터를 불러오지 못했어요. 다시 시도해 주세요.',
    );
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByText('캐릭터 1/8')).toBeVisible();
  });
});
