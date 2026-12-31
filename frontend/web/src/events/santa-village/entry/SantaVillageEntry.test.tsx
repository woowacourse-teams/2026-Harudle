import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { isVillageId, type Mailbox, type Village } from '../api/types';
import { getMailbox, getMyVillage } from '../api/villageApi';
import { isNativeApp } from '../../../shared/bridge';
import SantaVillageEntry from './SantaVillageEntry';

jest.mock('react-router', () => ({
  Link: ({
    to,
    children,
  }: {
    readonly to: string;
    readonly children: ReactNode;
  }) => <a href={to}>{children}</a>,
}));
jest.mock('../api/villageApi', () => ({
  getMyVillage: jest.fn(),
  getMailbox: jest.fn(),
}));
jest.mock('../../../shared/bridge', () => ({ isNativeApp: jest.fn() }));
jest.mock('./village.webp', () => 'village.webp');
jest.mock('./mailbox.webp', () => 'mailbox.webp');
jest.mock('./fold.svg', () => 'fold.svg');
jest.mock('./letter.svg', () => 'letter.svg');
jest.mock('./snow.svg', () => 'snow.svg');
jest.mock('./stars.svg', () => 'stars.svg');
jest.mock('./tree.webp', () => 'tree.webp');
jest.mock('../../../assets/icons/arrow-right.svg', () => 'arrow.svg');
jest.mock('../../../assets/icons/bottom-sheet-close.svg', () => 'close.svg');
jest.mock('../../../assets/icons/feed-category-chevron.svg', () => 'c.svg');
jest.mock('../../../assets/icons/chevron-right.svg', () => 'chevron.svg');

const mockGetMyVillage = jest.mocked(getMyVillage);
const mockGetMailbox = jest.mocked(getMailbox);
const mockIsNativeApp = jest.mocked(isNativeApp);

const FOLD_KEY = 'harudle.santa-village-entry';
const VILLAGE_ID = '5a17a000-0000-4000-8000-000000000001';
if (!isVillageId(VILLAGE_ID)) throw new Error('마을 ID 형식이 잘못됐어요.');

const VILLAGE: Village = {
  villageId: VILLAGE_ID,
  ownerNickname: '유나',
  main: { kind: 'teddy', look: {}, yaw: 0 },
  pieces: [],
  letterCount: 3,
  opensAt: '2026-12-25T00:00:00+09:00',
  closesAt: '2026-12-31T23:59:59+09:00',
};
const SEALED_MAILBOX: Mailbox = {
  opened: false,
  opensAt: VILLAGE.opensAt,
  letters: [],
};

const LOGIN_KEY = 'harudle.has-completed-oauth';
const logIn = (): void => {
  localStorage.setItem(LOGIN_KEY, 'true');
};

// 다른 탭에서 로그인 표시를 바꾸면 이 탭에는 storage 이벤트만 온다.
const changeLoginInOtherTab = (loggedIn: boolean): void => {
  act((): void => {
    if (loggedIn) logIn();
    else localStorage.removeItem(LOGIN_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: LOGIN_KEY }));
  });
};

const renderEntry = (): void => {
  render(
    <ul>
      <SantaVillageEntry refreshing={false} />
    </ul>,
  );
};

beforeEach((): void => {
  localStorage.clear();
  mockIsNativeApp.mockReturnValue(true);
  mockGetMyVillage.mockResolvedValue(null);
  mockGetMailbox.mockResolvedValue(SEALED_MAILBOX);
  HTMLDialogElement.prototype.showModal = function showModal(): void {
    this.setAttribute('open', '');
  };
});

describe('산타마을 홈 카드', () => {
  it('로그인하지 않았으면 내 마을을 묻지 않고 앱에서는 만들기 화면으로 보낸다', () => {
    renderEntry();

    expect(screen.getByRole('link', { name: /마을 만들기/ })).toHaveAttribute(
      'href',
      '/village/new',
    );
    expect(mockGetMyVillage).not.toHaveBeenCalled();
  });

  it('웹에서 누르면 앱 설치 안내 시트를 연다', async () => {
    mockIsNativeApp.mockReturnValue(false);
    renderEntry();

    await userEvent.click(
      screen.getByRole('button', { name: /앱에서 마을 만들기/ }),
    );

    const sheet = screen.getByRole('dialog');
    expect(sheet).toHaveAttribute('open');
    expect(sheet).toHaveTextContent('산타마을은 하루들 앱에서 만들 수 있어요');
    expect(
      screen.getAllByRole('link', { name: /에서 받기|하루들 앱 받기/ }).length,
    ).toBeGreaterThan(0);
  });

  it('내 마을을 불러오지 못하면 마을이 없는 카드로 보여 준다', async () => {
    logIn();
    mockGetMyVillage.mockRejectedValue(new Error('network'));
    renderEntry();

    expect(
      await screen.findByRole('link', { name: /마을 만들기/ }),
    ).toHaveAttribute('href', '/village/new');
  });

  it('마을 주인은 새 편지 수와 함께 내 마을로 간다', async () => {
    logIn();
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    renderEntry();

    const link = await screen.findByRole('link', { name: /내 산타마을 보기/ });
    expect(link).toHaveAttribute('href', `/village/${VILLAGE_ID}`);
    expect(link).toHaveTextContent('편지 3통이 쌓였어요');
  });

  it('편지함을 불러오지 못해도 마을 주인의 카드로 내 마을에 간다', async () => {
    logIn();
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    mockGetMailbox.mockRejectedValue(new Error('network'));
    renderEntry();

    const link = await screen.findByRole('link', { name: /내 산타마을 보기/ });
    expect(link).toHaveAttribute('href', `/village/${VILLAGE_ID}`);
    expect(link).toHaveTextContent('편지함을 확인해 보세요');
  });

  it('편지함을 불러오지 못해도 전에 닫은 마을 주인의 띠는 남는다', async () => {
    logIn();
    localStorage.setItem(FOLD_KEY, 'hidden');
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    mockGetMailbox.mockRejectedValue(new Error('network'));
    renderEntry();

    expect(
      await screen.findByRole('link', {
        name: /내 산타마을.*편지함을 확인해 보세요/,
      }),
    ).toHaveAttribute('href', `/village/${VILLAGE_ID}`);
    expect(
      screen.queryByRole('button', { name: '산타마을 안내 닫기' }),
    ).not.toBeInTheDocument();
  });

  it('다른 탭에서 로그아웃하면 내 마을 대신 만들기 카드를 보여 준다', async () => {
    logIn();
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    renderEntry();
    await screen.findByRole('link', { name: /내 산타마을 보기/ });

    changeLoginInOtherTab(false);

    expect(screen.getByRole('link', { name: /마을 만들기/ })).toHaveAttribute(
      'href',
      '/village/new',
    );
    expect(screen.queryByText('편지 3통이 쌓였어요')).not.toBeInTheDocument();
  });

  it('다른 탭에서 로그인하면 내 마을을 불러온다', async () => {
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    renderEntry();

    changeLoginInOtherTab(true);

    expect(
      await screen.findByRole('link', { name: /내 산타마을 보기/ }),
    ).toHaveAttribute('href', `/village/${VILLAGE_ID}`);
  });

  it('피드를 새로고침하면 편지함을 다시 읽어 개봉 상태로 바꾼다', async () => {
    logIn();
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    const { rerender } = render(
      <ul>
        <SantaVillageEntry refreshing={false} />
      </ul>,
    );
    expect(
      await screen.findByRole('link', { name: /편지 3통이 쌓였어요/ }),
    ).toBeInTheDocument();

    mockGetMailbox.mockResolvedValue({ ...SEALED_MAILBOX, opened: true });
    rerender(
      <ul>
        <SantaVillageEntry refreshing />
      </ul>,
    );
    rerender(
      <ul>
        <SantaVillageEntry refreshing={false} />
      </ul>,
    );

    expect(
      await screen.findByRole('link', { name: /네컷 편지가 열렸어요/ }),
    ).toBeInTheDocument();
  });

  it('카드를 접으면 띠로 남고, 마을이 없으면 띠도 닫을 수 있다', async () => {
    renderEntry();

    await userEvent.click(
      screen.getByRole('button', { name: '산타마을 카드 접기' }),
    );
    expect(screen.getByRole('link', { name: /산타마을 만들기/ })).toBeVisible();
    expect(localStorage.getItem(FOLD_KEY)).toBe('band');

    await userEvent.click(
      screen.getByRole('button', { name: '산타마을 안내 닫기' }),
    );
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(localStorage.getItem(FOLD_KEY)).toBe('hidden');
  });

  it('마을 주인은 띠를 닫을 수 없고, 전에 닫았어도 띠가 남는다', async () => {
    logIn();
    localStorage.setItem(FOLD_KEY, 'hidden');
    mockGetMyVillage.mockResolvedValue(VILLAGE);
    renderEntry();

    expect(
      await screen.findByRole('link', { name: /내 산타마을/ }),
    ).toHaveAttribute('href', `/village/${VILLAGE_ID}`);
    expect(
      screen.queryByRole('button', { name: '산타마을 안내 닫기' }),
    ).not.toBeInTheDocument();
  });
});
