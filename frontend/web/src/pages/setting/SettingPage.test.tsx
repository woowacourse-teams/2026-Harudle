import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SettingPage from './SettingPage';
import type { getUserProfile } from '../../domain/user/profile';

const mockGetProfile = jest.fn<typeof getUserProfile>();

jest.mock('react-router', () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: React.ReactNode;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

jest.mock('../../domain/user/profile', () => ({
  ...jest.requireActual<typeof import('../../domain/user/profile')>(
    '../../domain/user/profile',
  ),
  getUserProfile: () => mockGetProfile(),
}));
jest.mock('../../shared/BottomNavigationLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('./useLogout', () => ({
  __esModule: true,
  default: () => ({ request: { status: 'idle' }, handleLogout: jest.fn() }),
}));
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/images/request-fail.png', () => 'request-fail.png');
jest.mock(
  '../../assets/icons/settings-blocked.svg',
  () => 'settings-blocked.svg',
);
jest.mock(
  '../../assets/icons/settings-feedback.svg',
  () => 'settings-feedback.svg',
);
jest.mock('../../assets/icons/settings-terms.svg', () => 'settings-terms.svg');
jest.mock(
  '../../assets/icons/settings-notification.svg',
  () => 'settings-notification.svg',
);
jest.mock(
  '../../assets/icons/settings-privacy.svg',
  () => 'settings-privacy.svg',
);
jest.mock(
  '../../assets/icons/settings-version.svg',
  () => 'settings-version.svg',
);
jest.mock(
  '../../assets/icons/settings-logout.svg',
  () => 'settings-logout.svg',
);
jest.mock(
  '../../assets/icons/settings-account.svg',
  () => 'settings-account.svg',
);
jest.mock(
  '../../assets/icons/settings-chevron.svg',
  () => 'settings-chevron.svg',
);
jest.mock(
  '../../assets/icons/settings-external.svg',
  () => 'settings-external.svg',
);
jest.mock('../../assets/images/profile-fallback.svg', () => 'fallback.svg');

const profile = {
  id: 'user-1',
  name: '정연준',
  nickname: '연준',
  profileImageUrl: '/profile-images/v1/5.png',
  email: null,
  role: 'USER' as const,
  oauthProviders: ['kakao' as const],
  createdAt: '2026-10-12T00:00:00Z',
};

beforeEach((): void => {
  Object.defineProperty(globalThis, '__APP_VERSION__', {
    value: '1.1.0',
    configurable: true,
  });
  mockGetProfile.mockReset().mockResolvedValue(profile);
});

describe('설정 메뉴', (): void => {
  it('계정 정보 항목은 회원 탈퇴가 있는 계정 화면으로 연결한다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(
      await screen.findByRole('link', { name: '계정 정보' }),
    ).toHaveAttribute('href', '/setting/account');
    expect(
      screen.queryByRole('button', { name: '회원 탈퇴' }),
    ).not.toBeInTheDocument();
  });

  it('프로필 조회가 실패해도 계정 정보 화면으로 갈 수 있다', async (): Promise<void> => {
    mockGetProfile.mockRejectedValueOnce(new Error('프로필 조회 실패'));
    render(<SettingPage />);

    expect(
      await screen.findByRole('link', { name: '계정 정보' }),
    ).toHaveAttribute('href', '/setting/account');
  });

  it('차단한 사용자 항목은 별도 관리 화면으로 연결한다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(
      await screen.findByRole('link', { name: '차단한 사용자' }),
    ).toHaveAttribute('href', '/setting/blocked-users');
  });

  it('버전은 누르지 않아도 메뉴 목록에서 바로 보인다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(await screen.findByText('버전')).toBeInTheDocument();
    expect(screen.getByText('1.1.0')).toBeInTheDocument();
  });

  it('캐릭터와 프로필 수정은 마이페이지에서 다루고 설정에는 두지 않는다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(await screen.findByText('연준')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: '내 캐릭터' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '프로필 수정' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '프로필 사진 수정' }),
    ).not.toBeInTheDocument();
  });
});

describe('설정의 프로필 사진', (): void => {
  it('사진을 불러오지 못하면 기본 사진을 보여주고 프로필을 한 번만 다시 조회한다', async (): Promise<void> => {
    render(<SettingPage />);
    await screen.findByText('연준');
    const image = document.querySelector<HTMLImageElement>(
      'img[src="/profile-images/v1/5.png"]',
    );
    if (!image) throw new Error('프로필 사진이 없습니다.');
    mockGetProfile.mockResolvedValueOnce({
      ...profile,
      nickname: '새닉네임',
      profileImageUrl: '/profile-images/v1/8.png',
    });

    fireEvent.error(image);

    expect(image).toHaveAttribute('src', 'fallback.svg');
    expect(await screen.findByText('새닉네임')).toBeInTheDocument();
    await waitFor(() =>
      expect(image).toHaveAttribute('src', '/profile-images/v1/8.png'),
    );
    fireEvent.error(image);
    expect(image).toHaveAttribute('src', 'fallback.svg');
    expect(mockGetProfile).toHaveBeenCalledTimes(2);
  });
});

describe('설정의 문서 열람 진입', (): void => {
  it('약관과 개인정보를 각각 공개 내부 경로로 연결한다', async (): Promise<void> => {
    render(<SettingPage />);
    await screen.findByText('연준');
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(
      screen.getByRole('link', { name: '개인정보처리방침' }),
    ).toHaveAttribute('href', '/legal/privacy');
  });
});
