import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CharacterEditPage from './CharacterEditPage';
import {
  createCharacter,
  getCharacters,
  updateCharacter,
  type Character,
} from '../../domain/character/character';
import { MOCK_SEED_CHARACTERS } from '../../mocks/characterMockData';
import { RequestError, type ProblemDetails } from '../../shared/api';
import { ToastProvider } from '../../shared/ToastContext';

interface MockLinkProps extends ComponentProps<'a'> {
  readonly to: string;
}

const mockNavigate = jest.fn<(to: string) => void>();
let mockParams: { characterId?: string } = {};

jest.mock('react-router', () => ({
  Link: ({ to, ...props }: MockLinkProps) => <a href={to} {...props} />,
  useNavigate: () => mockNavigate,
  useParams: () => mockParams,
  useSearchParams: () => [new URLSearchParams()],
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
  mockNavigate.mockReset();
  jest.mocked(getCharacters).mockReset().mockResolvedValue([jiwoo, minji]);
  jest.mocked(createCharacter).mockReset();
  jest.mocked(updateCharacter).mockReset();
});

describe('캐릭터 등록 화면', (): void => {
  it('반려동물은 외형을 적은 뒤에만 저장하고 목록으로 돌아간다', async (): Promise<void> => {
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
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor((): void =>
      expect(mockNavigate).toHaveBeenCalledWith('/setting/characters'),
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
      await screen.findByRole('button', { name: '주인공' }),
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
