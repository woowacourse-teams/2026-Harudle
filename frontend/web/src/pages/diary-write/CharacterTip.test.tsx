import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ComponentProps } from 'react';
import { render, screen, within } from '@testing-library/react';
import CharacterTip from './CharacterTip';
import {
  getCharacters,
  type Character,
} from '../../domain/character/character';
import { MOCK_SEED_CHARACTERS } from '../../mocks/characterMockData';

interface MockLinkProps extends ComponentProps<'a'> {
  readonly to: string;
}

jest.mock('react-router', () => ({
  Link: ({ to, ...props }: MockLinkProps) => <a href={to} {...props} />,
}));
jest.mock('../../domain/character/character', () => ({
  ...jest.requireActual<typeof import('../../domain/character/character')>(
    '../../domain/character/character',
  ),
  getCharacters: jest.fn(),
}));

const [jiwoo, minji] = MOCK_SEED_CHARACTERS as readonly [Character, Character];

beforeEach((): void => {
  jest.mocked(getCharacters).mockReset();
});

describe('일기 작성의 캐릭터 안내', (): void => {
  it('주인공과 일기에 나온 캐릭터를 처음 나온 순서로 보여 준다', async (): Promise<void> => {
    const doyun: Character = {
      ...minji,
      id: 'doyun',
      name: '도윤',
      aliases: [],
    };
    jest.mocked(getCharacters).mockResolvedValue([jiwoo, minji, doyun]);

    render(<CharacterTip diaryContent="도윤이랑 민지랑 농구를 했다." />);

    const chips = await screen.findByRole('list', {
      name: '이 만화에 나올 등록 캐릭터',
    });
    expect(
      within(chips)
        .getAllByRole('listitem')
        .map((item): string | null => item.textContent),
    ).toEqual(['지우', '도윤', '민지']);
    expect(screen.getByRole('link', { name: '캐릭터 관리' })).toHaveAttribute(
      'href',
      '/mypage?tab=characters',
    );
  });

  it('등록한 캐릭터가 없거나 불러오지 못하면 등록 안내를 보여 준다', async (): Promise<void> => {
    jest.mocked(getCharacters).mockRejectedValue(new Error('offline'));

    render(<CharacterTip diaryContent="민지랑 놀았다." />);

    expect(
      await screen.findByRole('link', { name: '캐릭터 등록' }),
    ).toHaveAttribute('href', '/mypage?tab=characters');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('불러오는 동안 등록 안내 대신 칩 자리를 스켈레톤으로 채운다', async (): Promise<void> => {
    let resolve: (characters: readonly Character[]) => void = (): void => {};
    jest.mocked(getCharacters).mockReturnValue(
      new Promise((done): void => {
        resolve = done;
      }),
    );

    render(<CharacterTip diaryContent="민지랑 놀았다." />);

    expect(screen.getByTestId('character-chip-skeleton')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: '캐릭터 등록' }),
    ).not.toBeInTheDocument();

    resolve([jiwoo]);

    expect(
      await screen.findByRole('list', { name: '이 만화에 나올 등록 캐릭터' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('character-chip-skeleton'),
    ).not.toBeInTheDocument();
  });
});
