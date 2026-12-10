import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import SettingPage from './SettingPage';

jest.mock('react-router', () => ({
  Navigate: ({ to }: { to: string }) => <div>{`navigate:${to}`}</div>,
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

jest.mock('./useLogout', () => ({
  __esModule: true,
  default: () => ({ request: { status: 'idle' }, handleLogout: jest.fn() }),
}));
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
jest.mock('../../assets/icons/back.svg', () => 'back.svg');

beforeEach((): void => {
  localStorage.setItem('harudle.has-completed-oauth', 'true');
  Object.defineProperty(globalThis, '__APP_VERSION__', {
    value: '1.1.0',
    configurable: true,
  });
});

describe('설정 메뉴', (): void => {
  it('로그인 이력이 없으면 공개 피드로 보낸다', (): void => {
    localStorage.removeItem('harudle.has-completed-oauth');
    render(<SettingPage />);

    expect(screen.getByText('navigate:/')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '로그아웃' }),
    ).not.toBeInTheDocument();
  });

  it('하단 메뉴 대신 마이페이지로 돌아가는 버튼을 보여준다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(
      await screen.findByRole('link', { name: '마이페이지로 돌아가기' }),
    ).toHaveAttribute('href', '/mypage');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('프로필 카드는 마이페이지와 계정 정보에 맡기고 설정에서는 조회하지 않는다', (): void => {
    render(<SettingPage />);

    expect(screen.getByRole('button', { name: '로그아웃' })).toBeVisible();
    expect(
      screen.queryByRole('img', { name: '로딩 중' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('카카오', { exact: false }),
    ).not.toBeInTheDocument();
  });

  it('계정 정보 항목은 회원 탈퇴가 있는 계정 화면으로 연결한다', async (): Promise<void> => {
    render(<SettingPage />);

    expect(
      await screen.findByRole('link', { name: '계정 정보' }),
    ).toHaveAttribute('href', '/setting/account');
    expect(
      screen.queryByRole('button', { name: '회원 탈퇴' }),
    ).not.toBeInTheDocument();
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

describe('설정의 문서 열람 진입', (): void => {
  it('약관과 개인정보를 각각 공개 내부 경로로 연결한다', async (): Promise<void> => {
    render(<SettingPage />);
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(
      screen.getByRole('link', { name: '개인정보처리방침' }),
    ).toHaveAttribute('href', '/legal/privacy');
  });
});
