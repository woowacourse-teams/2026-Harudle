import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountPage from './AccountPage';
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
jest.mock('../setting/WithdrawalModal', () => ({
  __esModule: true,
  default: () => <div>정말 탈퇴하시겠어요?</div>,
}));
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/images/request-fail.png', () => 'request-fail.png');
jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock(
  '../../assets/icons/settings-withdraw.svg',
  () => 'settings-withdraw.svg',
);

const profile = {
  id: 'user-1',
  name: '정연준',
  nickname: '연준',
  profileImageUrl: '/profile-images/v1/5.png',
  email: null,
  role: 'USER' as const,
  oauthProviders: ['kakao' as const, 'google' as const],
  createdAt: '2026-10-12T00:00:00Z',
};

beforeEach((): void => {
  mockGetProfile.mockReset().mockResolvedValue(profile);
});

describe('계정 정보', (): void => {
  it('로그인한 계정의 로그인 방식과 이름을 보여준다', async (): Promise<void> => {
    render(<AccountPage />);

    expect(await screen.findByText('카카오, Google')).toBeInTheDocument();
    expect(screen.getByText('정연준')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '설정으로 돌아가기' }),
    ).toHaveAttribute('href', '/setting');
  });

  it('회원 탈퇴 확인창을 연다', async (): Promise<void> => {
    render(<AccountPage />);
    await userEvent.click(
      await screen.findByRole('button', { name: '회원 탈퇴' }),
    );

    expect(screen.getByText('정말 탈퇴하시겠어요?')).toBeInTheDocument();
  });

  it('프로필 조회가 실패해도 탈퇴 버튼을 표시한다', async (): Promise<void> => {
    mockGetProfile.mockRejectedValueOnce(new Error('프로필 조회 실패'));
    render(<AccountPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '프로필 조회 실패',
    );
    expect(
      screen.getByRole('button', { name: '회원 탈퇴' }),
    ).toBeInTheDocument();
  });
});
