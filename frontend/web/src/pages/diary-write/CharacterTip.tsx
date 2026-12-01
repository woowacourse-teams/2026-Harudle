import { css } from '@emotion/react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import {
  findMentionedCharacters,
  getCharacters,
  type Character,
} from '../../domain/character/character';
import { theme } from '../../styles/theme';
import { DIARY_WRITE_COPY } from './copy';

/**
 * 일기에 쓸 등록 캐릭터를 알려 준다. 서버의 후보 선정처럼 주인공은 항상, 다른 캐릭터는 이름이나 별칭이
 * 나올 때 보여 준다. 캐릭터를 불러오지 못하면 등록 안내만 보여 주고 일기 작성은 막지 않는다.
 */
const CharacterTip = ({
  diaryContent,
}: {
  readonly diaryContent: string;
}): ReactElement => {
  const [characters, setCharacters] = useState<readonly Character[] | null>(
    null,
  );

  useEffect((): (() => void) => {
    const controller = new AbortController();
    getCharacters(controller.signal)
      .then((items): void => {
        if (!controller.signal.aborted) setCharacters(items);
      })
      .catch((): void => {
        if (!controller.signal.aborted) setCharacters([]);
      });
    return (): void => controller.abort();
  }, []);

  if (characters === null || characters.length === 0) {
    return (
      <div css={tipStyle}>
        <span css={iconStyle} aria-hidden="true">
          ✨
        </span>
        <p css={textStyle}>
          {DIARY_WRITE_COPY.characterTipEmpty}{' '}
          <Link to="/setting/characters" css={linkStyle}>
            {DIARY_WRITE_COPY.characterRegister}
          </Link>
        </p>
      </div>
    );
  }

  const protagonist =
    characters.find((character): boolean => character.role === 'PROTAGONIST') ??
    null;
  const mentioned = findMentionedCharacters(
    characters.filter((character): boolean => character.role !== 'PROTAGONIST'),
    diaryContent,
  );
  const shown = protagonist === null ? mentioned : [protagonist, ...mentioned];

  return (
    <div css={tipStyle}>
      <span css={iconStyle} aria-hidden="true">
        ✨
      </span>
      <div css={contentStyle}>
        <p css={[textStyle, shown.length > 0 && headerStyle]}>
          <span>
            {shown.length > 0
              ? DIARY_WRITE_COPY.characterTipMentioned
              : DIARY_WRITE_COPY.characterTipRegistered}
          </span>{' '}
          <Link to="/setting/characters" css={linkStyle}>
            {DIARY_WRITE_COPY.characterManage}
          </Link>
        </p>
        {shown.length > 0 && (
          <ul css={chipListStyle} aria-label={DIARY_WRITE_COPY.characterChips}>
            {shown.map((character): ReactElement => (
              <li key={character.id} css={chipStyle}>
                {character.name}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default CharacterTip;

const tipStyle = css`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 12px;
  background-color: ${theme.colors.background.brandWeak};
`;

const iconStyle = css`
  flex-shrink: 0;
  font-size: 16px;
  line-height: 22px;
`;

const contentStyle = css`
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 8px;
  min-width: 0;
`;

const textStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 22px;
  word-break: keep-all;
`;

const headerStyle = css`
  display: flex;
  justify-content: space-between;
  gap: 8px;
`;

const linkStyle = css`
  color: ${theme.colors.foreground.brand};
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
`;

const chipListStyle = css`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const chipStyle = css`
  padding: 2px 10px;
  border: 1px solid ${theme.colors.stroke.brandWeak};
  border-radius: 999px;
  background-color: ${theme.colors.background.surface};
  color: ${theme.colors.foreground.brand};
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
`;
