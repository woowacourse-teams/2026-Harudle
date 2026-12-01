import { css } from '@emotion/react';
import type { ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import chevronRightIcon from '../../assets/icons/chevron-right.svg';
import emptyPersonAndDog from '../../assets/images/empty-person-and-dog.png';
import {
  CHARACTER_LIMITS,
  CHARACTER_ROLE_LABELS,
  type Character,
} from '../../domain/character/character';
import useCharacterBook, {
  type CharacterBook,
} from '../../domain/character/useCharacterBook';
import ActionButton from '../../shared/ActionButton';
import LoadingSpinner from '../../shared/LoadingSpinner';
import PageHeader from '../../shared/PageHeader';
import { theme } from '../../styles/theme';
import { CHARACTER_LIST_COPY } from './copy';

const CharacterListPage = () => {
  const { request, reload } = useCharacterBook();

  return (
    <main css={pageStyle}>
      <PageHeader
        left={
          <Link
            to="/setting"
            aria-label={CHARACTER_LIST_COPY.back}
            css={backButtonStyle}
          >
            <img src={backIcon} alt="" />
          </Link>
        }
        title={CHARACTER_LIST_COPY.title}
        right={null}
      />
      {request.status === 'success' ? (
        <CharacterList book={request.data} />
      ) : request.status === 'error' ? (
        <div css={errorStyle} role="alert">
          <p>{request.error.message}</p>
          <ActionButton
            label={CHARACTER_LIST_COPY.retry}
            variant="secondary"
            onClick={(): void => void reload()}
          />
        </div>
      ) : (
        <LoadingSpinner />
      )}
    </main>
  );
};

export default CharacterListPage;

const CharacterList = ({ book }: { readonly book: CharacterBook }) => {
  const navigate = useNavigate();
  const { characters } = book;
  const max = CHARACTER_LIMITS.maxCharacterCount;
  const isFull = characters.length >= max;

  if (characters.length === 0) {
    return (
      <div css={emptyStyle}>
        <img src={emptyPersonAndDog} alt="" css={emptyImageStyle} />
        <strong css={emptyTitleStyle}>{CHARACTER_LIST_COPY.emptyTitle}</strong>
        <p css={descriptionStyle}>{CHARACTER_LIST_COPY.emptyDescription}</p>
        <div css={emptyActionStyle}>
          <ActionButton
            label={CHARACTER_LIST_COPY.emptyAction}
            onClick={(): void =>
              void navigate('/setting/characters/new?role=PROTAGONIST')
            }
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div css={introStyle}>
        <p css={descriptionStyle}>{CHARACTER_LIST_COPY.description}</p>
        <span css={countStyle}>
          {CHARACTER_LIST_COPY.count(characters.length, max)}
        </span>
      </div>
      <ul css={listStyle}>
        {characters.map((character): ReactElement => (
          <li key={character.id}>
            <CharacterRow character={character} />
          </li>
        ))}
      </ul>
      <div css={footerStyle}>
        {isFull && (
          <p css={limitStyle}>{CHARACTER_LIST_COPY.limitReached(max)}</p>
        )}
        <ActionButton
          label={CHARACTER_LIST_COPY.add}
          disabled={isFull}
          onClick={(): void => void navigate('/setting/characters/new')}
        />
      </div>
    </>
  );
};

const CharacterRow = ({ character }: { readonly character: Character }) => {
  const notice =
    character.appearanceStatus === 'PENDING'
      ? CHARACTER_LIST_COPY.appearancePending
      : character.appearanceStatus === 'REJECTED'
        ? CHARACTER_LIST_COPY.appearanceRejected
        : null;

  return (
    <Link to={`/setting/characters/${character.id}`} css={rowStyle}>
      <div css={rowContentStyle}>
        <div css={rowTitleStyle}>
          <strong css={nameStyle}>{character.name}</strong>
          <span css={roleBadgeStyle(character.role === 'PROTAGONIST')}>
            {CHARACTER_ROLE_LABELS[character.role]}
          </span>
        </div>
        <p css={summaryStyle}>
          {character.appearance ?? CHARACTER_LIST_COPY.noAppearance}
        </p>
        {character.aliases.length > 0 && (
          <p css={aliasStyle}>
            {CHARACTER_LIST_COPY.aliases(character.aliases)}
          </p>
        )}
        {notice !== null && <p css={noticeStyle}>{notice}</p>}
      </div>
      <img
        src={chevronRightIcon}
        alt=""
        aria-hidden="true"
        css={chevronStyle}
      />
    </Link>
  );
};

const pageStyle = css`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  padding: 4px 20px 20px;
  overflow-y: auto;

  & > header {
    flex-shrink: 0;
  }
`;

const backButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;

  img {
    width: 24px;
    height: 24px;
  }
`;

const introStyle = css`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
`;

const descriptionStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 14px;
  line-height: 22px;
  word-break: keep-all;
`;

const countStyle = css`
  flex-shrink: 0;
  color: ${theme.colors.foreground.brand};
  font-size: 14px;
  font-weight: 600;
  line-height: 22px;
`;

const listStyle = css`
  overflow: hidden;
  margin: 0;
  padding: 0;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 16px;
  list-style: none;

  & > li + li {
    border-top: 1px solid ${theme.colors.stroke.divider};
  }
`;

const rowStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  color: ${theme.colors.foreground.neutral};
  text-decoration: none;

  &:active {
    background-color: #f8f7fa;
  }
`;

const rowContentStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;

const rowTitleStyle = css`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const nameStyle = css`
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
`;

const roleBadgeStyle = (isProtagonist: boolean) => css`
  padding: 2px 8px;
  border-radius: 999px;
  background-color: ${
    isProtagonist
      ? theme.colors.background.brandWeak
      : theme.colors.background.neutralSubtle
  };
  color: ${
    isProtagonist
      ? theme.colors.foreground.brand
      : theme.colors.foreground.neutralMuted
  };
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
`;

const summaryStyle = css`
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: ${theme.colors.foreground.neutral};
  font-size: 14px;
  line-height: 22px;
  word-break: keep-all;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
`;

const aliasStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 20px;
`;

const noticeStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.critical};
  font-size: 13px;
  line-height: 20px;
`;

const chevronStyle = css`
  flex-shrink: 0;
  width: 20px;
  height: 20px;
`;

const footerStyle = css`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
`;

const limitStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 20px;
  text-align: center;
`;

const emptyStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
`;

const emptyImageStyle = css`
  width: 240px;
  height: 184px;
  object-fit: cover;
`;

const emptyTitleStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 20px;
  font-weight: 700;
  line-height: 30px;
`;

const emptyActionStyle = css`
  width: 100%;
  margin-top: 24px;
`;

const errorStyle = css`
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: ${theme.colors.foreground.critical};
  font-size: 14px;
  line-height: 22px;
`;
