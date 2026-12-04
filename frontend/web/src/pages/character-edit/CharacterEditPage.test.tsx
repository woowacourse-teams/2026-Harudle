import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CharacterEditPage from './CharacterEditPage';
import {
  createCharacter,
  deleteCharacter,
  getCharacters,
  updateCharacter,
  type Character,
} from '../../domain/character/character';
import { MOCK_SEED_CHARACTERS } from '../../mocks/characterMockData';
import { RequestError, type ProblemDetails } from '../../shared/api';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import { ToastProvider } from '../../shared/ToastContext';

interface MockLinkProps extends ComponentProps<'a'> {
  readonly to: string;
}

const mockNavigate =
  jest.fn<(to: string | number, options?: { replace?: boolean }) => void>();
let mockParams: { characterId?: string } = {};
let mockLocationState: unknown = null;

jest.mock('react-router', () => ({
  Link: ({ to, ...props }: MockLinkProps) => <a href={to} {...props} />,
  useLocation: () => ({ state: mockLocationState }),
  useNavigate: () => mockNavigate,
  useParams: () => mockParams,
}));
jest.mock('../../domain/character/character', () => ({
  ...jest.requireActual<typeof import('../../domain/character/character')>(
    '../../domain/character/character',
  ),
  getCharacters: jest.fn(),
  createCharacter: jest.fn(),
  updateCharacter: jest.fn(),
  deleteCharacter: jest.fn(),
}));
jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock('../../assets/icons/feed-more.svg', () => 'more.svg');
jest.mock('../../assets/icons/delete.svg', () => 'delete.svg');
jest.mock('../../assets/icons/bottom-sheet-close.svg', () => 'close.svg');
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/icons/toast-success.svg', () => 'toast-success.svg');
jest.mock('../../assets/icons/toast-error.svg', () => 'toast-error.svg');
jest.mock('../../assets/icons/toast-loading.svg', () => 'toast-loading.svg');

const [jiwoo, minji] = MOCK_SEED_CHARACTERS as readonly [Character, Character];

const problem = (code: string, detail: string): ProblemDetails => ({
  type: `urn:harudle:problem:${code}`,
  title: code,
  status: 409,
  detail,
  instance: '/api/v1/me/characters',
  code,
});

const renderPage = (): void => {
  render(
    <ToastProvider>
      <CharacterEditPage />
    </ToastProvider>,
  );
};

beforeEach((): void => {
  mockParams = {};
  mockLocationState = null;
  mockNavigate.mockReset();
  jest.mocked(getCharacters).mockReset().mockResolvedValue([jiwoo, minji]);
  jest.mocked(createCharacter).mockReset();
  jest.mocked(updateCharacter).mockReset();
  jest.mocked(deleteCharacter).mockReset();
});

describe('캐릭터 등록 화면', (): void => {
  it('반려동물은 외형을 적은 뒤에만 저장하고 마이페이지 캐릭터 탭으로 돌아간다', async (): Promise<void> => {
    const user = userEvent.setup();
    jest.mocked(createCharacter).mockResolvedValue({
      ...minji,
      id: 'pet',
      role: 'PET',
      name: '콩이',
      appearance: '흰색 말티즈, 분홍 목줄',
      appearanceNote: null,
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: '반려동물' }));
    await user.type(screen.getByLabelText('이름'), '콩이');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      screen.getByText('어떤 동물인지 외형에 적어 주세요.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('외형')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(createCharacter).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('외형'), '흰색 말티즈, 분홍 목줄');
    expect(screen.getByLabelText('외형')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor((): void =>
      expect(mockNavigate).toHaveBeenCalledWith('/mypage?tab=characters', {
        replace: true,
      }),
    );
    expect(createCharacter).toHaveBeenCalledWith({
      role: 'PET',
      name: '콩이',
      aliases: [],
      appearance: '흰색 말티즈, 분홍 목줄',
    });
  });

  it('이미 있는 주인공은 고를 수 없다', async (): Promise<void> => {
    renderPage();

    expect(
      await screen.findByRole('button', { name: '나 (주인공)' }),
    ).toBeDisabled();
  });

  it('다른 캐릭터와 겹치는 이름은 이름 입력 아래에 서버 오류를 보여 준다', async (): Promise<void> => {
    const user = userEvent.setup();
    jest
      .mocked(createCharacter)
      .mockRejectedValue(
        new RequestError(
          problem(
            'CHARACTER_NAME_ALREADY_USED',
            '다른 캐릭터가 이미 사용 중인 이름이나 별칭입니다.',
          ),
        ),
      );
    renderPage();

    await user.type(await screen.findByLabelText('이름'), '민지');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '다른 캐릭터가 이미 사용 중인 이름이나 별칭입니다.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('이름')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(mockNavigate).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('이름'), '야');
    expect(screen.getByLabelText('이름')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });
});

describe('캐릭터 수정 화면', (): void => {
  it('조회한 version으로 수정하고 별칭을 추가한다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest.mocked(updateCharacter).mockResolvedValue({ ...minji, version: 2 });
    renderPage();

    await user.type(await screen.findByLabelText('별칭'), '우리 민지{Enter}');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor((): void =>
      expect(updateCharacter).toHaveBeenCalledWith(
        minji.id,
        minji.version,
        expect.objectContaining({ aliases: ['민지야', '민지랑', '우리 민지'] }),
      ),
    );
  });

  it('추가를 누르지 않은 별칭도 함께 저장한다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest.mocked(updateCharacter).mockResolvedValue({ ...minji, version: 2 });
    renderPage();

    await user.type(await screen.findByLabelText('별칭'), '우리 민지');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor((): void =>
      expect(updateCharacter).toHaveBeenCalledWith(
        minji.id,
        minji.version,
        expect.objectContaining({ aliases: ['민지야', '민지랑', '우리 민지'] }),
      ),
    );
  });

  it('추가할 수 없는 별칭이 입력돼 있으면 저장하지 않는다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    renderPage();

    await user.type(await screen.findByLabelText('별칭'), '민지야');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText('이미 추가한 별칭이에요.'),
    ).toBeInTheDocument();
    expect(updateCharacter).not.toHaveBeenCalled();
  });

  it('다른 곳에서 먼저 수정됐으면 알리고 최신 정보를 다시 불러온다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest
      .mocked(updateCharacter)
      .mockRejectedValue(
        new RequestError(
          problem('CHARACTER_VERSION_CONFLICT', '먼저 수정되었습니다.'),
        ),
      );
    renderPage();

    await user.click(await screen.findByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '다른 곳에서 먼저 수정됐어요. 최신 정보를 다시 불러왔어요.',
      ),
    ).toBeInTheDocument();
    await waitFor((): void => expect(getCharacters).toHaveBeenCalledTimes(2));
  });

  it('저장된 추가 특징에서 빠진 내용은 입력을 바꾸기 전까지만 알려 준다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    renderPage();

    expect(
      await screen.findByText('주근깨는 그림에 반영되지 않아요.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('외형'), ', 안경');

    expect(
      screen.queryByText('주근깨는 그림에 반영되지 않아요.'),
    ).not.toBeInTheDocument();
  });
});

describe('캐릭터 저장 중', (): void => {
  it('서버가 거절한 별칭의 이유를 별칭 입력 아래에 보여 준다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest.mocked(updateCharacter).mockRejectedValue(
      new RequestError({
        ...problem('VALIDATION_ERROR', '입력값을 확인해 주세요.'),
        status: 400,
        errors: [
          { field: 'aliases', reason: '별칭은 10개까지 추가할 수 있어요.' },
        ],
      }),
    );
    renderPage();

    await user.click(await screen.findByRole('button', { name: '저장' }));

    expect(
      await screen.findByText('별칭은 10개까지 추가할 수 있어요.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('별칭')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('응답을 기다리는 동안 입력을 막는다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest.mocked(updateCharacter).mockReturnValue(new Promise((): void => {}));
    renderPage();

    await user.click(await screen.findByRole('button', { name: '저장' }));

    expect(screen.getByLabelText('이름')).toBeDisabled();
    expect(screen.getByLabelText('별칭')).toBeDisabled();
    expect(screen.getByLabelText('외형')).toBeDisabled();
  });
});

const stubDialogs = (): void => {
  // JSDOM에 없는 dialog API를 메뉴와 확인 창에만 보완한다.
  for (const dialog of screen.getAllByRole('dialog', { hidden: true })) {
    Object.defineProperties(dialog, {
      showModal: { value: (): void => dialog.setAttribute('open', '') },
      close: { value: (): void => dialog.removeAttribute('open') },
    });
  }
};

describe('캐릭터 삭제', (): void => {
  const openDeleteConfirm = async (
    user: ReturnType<typeof userEvent.setup>,
  ): Promise<void> => {
    await user.click(screen.getByRole('button', { name: '캐릭터 메뉴 열기' }));
    await user.click(screen.getByRole('button', { name: '캐릭터 삭제' }));
  };

  it('새로 등록할 때는 메뉴를 두지 않는다', async (): Promise<void> => {
    renderPage();

    await screen.findByRole('button', { name: '저장' });
    expect(
      screen.queryByRole('button', { name: '캐릭터 메뉴 열기' }),
    ).not.toBeInTheDocument();
  });

  it('메뉴에서 삭제 확인 창을 다시 열면 이전 오류를 지운다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockParams = { characterId: minji.id };
    jest
      .mocked(deleteCharacter)
      .mockRejectedValue(new Error('캐릭터를 삭제하지 못했어요.'));
    renderPage();

    await screen.findByRole('button', { name: '캐릭터 메뉴 열기' });
    stubDialogs();

    await openDeleteConfirm(user);
    await user.click(screen.getByRole('button', { name: '삭제' }));
    expect(
      await screen.findByText('캐릭터를 삭제하지 못했어요.'),
    ).toBeInTheDocument();

    await openDeleteConfirm(user);
    expect(
      screen.queryByText('캐릭터를 삭제하지 못했어요.'),
    ).not.toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('캐릭터 화면에서 돌아가기', (): void => {
  const saveAndWait = async (
    user: ReturnType<typeof userEvent.setup>,
  ): Promise<void> => {
    await user.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor((): void => expect(mockNavigate).toHaveBeenCalled());
  };

  const deleteAndWait = async (
    user: ReturnType<typeof userEvent.setup>,
  ): Promise<void> => {
    await screen.findByRole('button', { name: '캐릭터 메뉴 열기' });
    stubDialogs();
    await user.click(screen.getByRole('button', { name: '캐릭터 메뉴 열기' }));
    await user.click(screen.getByRole('button', { name: '캐릭터 삭제' }));
    await user.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor((): void => expect(mockNavigate).toHaveBeenCalled());
  };

  it.each([
    ['앱 안에서 들어오면 이전 화면으로', FROM_APP_STATE, [-1]],
    [
      '주소로 바로 들어오면 마이페이지 캐릭터 탭으로',
      null,
      ['/mypage?tab=characters', { replace: true }],
    ],
  ] as const)(
    '뒤로 가기·저장·삭제 모두 %s 돌아간다',
    async (_, state, expected): Promise<void> => {
      const user = userEvent.setup();
      mockLocationState = state;
      mockParams = { characterId: minji.id };
      jest.mocked(updateCharacter).mockResolvedValue({ ...minji, version: 2 });
      jest.mocked(deleteCharacter).mockResolvedValue(undefined);

      renderPage();
      await user.click(
        await screen.findByRole('button', { name: '내 캐릭터로 돌아가기' }),
      );
      expect(mockNavigate.mock.calls).toEqual([expected]);

      mockNavigate.mockClear();
      await saveAndWait(user);
      expect(mockNavigate.mock.calls).toEqual([expected]);

      mockNavigate.mockClear();
      await deleteAndWait(user);
      expect(mockNavigate.mock.calls).toEqual([expected]);
    },
  );
});
