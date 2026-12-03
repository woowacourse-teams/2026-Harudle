import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps, ReactNode } from 'react';
import ProfilePage from './ProfilePage';
import {
  getMemberFeeds,
  getMemberProfile,
  getProfileViewer,
  getRelationships,
  ProfileUnavailableError,
  setFollowing,
  type ProfileListPage,
  type ProfileMember,
} from './profileApi';

interface MockLinkProps extends ComponentProps<'a'> {
  readonly to: string;
}

jest.mock('react-router', () => ({
  Link: ({ to, children }: MockLinkProps) => <a href={to}>{children}</a>,
  useParams: () => ({ userId: 'member-1' }),
  useNavigate: () => jest.fn(),
  useLocation: () => ({ state: null }),
  useSearchParams: () => {
    const { useState } = jest.requireActual<typeof import('react')>('react');
    return useState(() => new URLSearchParams());
  },
}));
jest.mock('../../shared/BottomNavigationLayout', () => ({
  __esModule: true,
  default: ({ children }: { readonly children: ReactNode }) => children,
}));
jest.mock('../setting/ProfileEditModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../shared/DiaryImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../assets/images/profile-fallback.svg', () => 'fallback.svg');
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock('../../assets/icons/settings.svg', () => 'settings.svg');
jest.mock('./profileApi', () => ({
  ...jest.requireActual<typeof import('./profileApi')>('./profileApi'),
  getMemberFeeds: jest.fn(),
  getMemberProfile: jest.fn(),
  getProfileViewer: jest.fn(),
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

beforeEach((): void => {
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
  jest.mocked(getMemberFeeds).mockReset().mockResolvedValue(empty);
  jest.mocked(getRelationships).mockReset().mockResolvedValue(empty);
  jest.mocked(setFollowing).mockReset();
});

describe('회원 프로필', (): void => {
  it('비로그인 사용자가 직접 접근하면 계정 요청 없이 로그인 링크를 표시한다', () => {
    localStorage.removeItem('harudle.has-completed-oauth');
    render(<ProfilePage />);
    expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(getProfileViewer).not.toHaveBeenCalled();
    expect(getMemberProfile).not.toHaveBeenCalled();
  });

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
    expect(getMemberFeeds).not.toHaveBeenCalled();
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
    expect(setFollowing).toHaveBeenLastCalledWith('member-1', true);
    expect(screen.getByRole('button', { name: '처리 중…' })).toBeDisabled();
    await act(async (): Promise<void> => finish());
    expect(
      await screen.findByRole('button', { name: '팔로우 취소' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: '팔로워 3' })).toBeVisible();
  });

  it('목록을 바꾸면 이전 지연 응답이 새 목록에 섞이지 않는다', async () => {
    const user = userEvent.setup();
    let finish: (
      value: ProfileListPage<ProfileMember>,
    ) => void = (): void => {};
    jest.mocked(getRelationships).mockImplementation((_user, list) =>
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
    await user.click(screen.getByRole('button', { name: '팔로잉 2' }));
    expect(oldRequest[3].aborted).toBe(true);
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
    expect(getRelationships).toHaveBeenLastCalledWith(
      'member-1',
      'following',
      'page-2',
      expect.any(AbortSignal),
    );
  });
});
