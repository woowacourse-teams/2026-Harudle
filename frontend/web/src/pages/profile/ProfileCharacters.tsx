import { css } from '@emotion/react';
import {
  useEffect,
  useImperativeHandle,
  type ReactElement,
  type Ref,
} from 'react';
import { Link, useNavigate } from 'react-router';
import briefcaseIcon from '../../assets/icons/briefcase.svg';
import ellipsisIcon from '../../assets/icons/ellipsis.svg';
import heartIcon from '../../assets/icons/heart.svg';
import homeIcon from '../../assets/icons/home.svg';
import pawIcon from '../../assets/icons/paw.svg';
import plusIcon from '../../assets/icons/plus.svg';
import starIcon from '../../assets/icons/star.svg';
import twoPeopleIcon from '../../assets/icons/two-people.svg';
import emptyPersonAndDog from '../../assets/images/empty-person-and-dog.png';
import {
  CHARACTER_LIMITS,
  CHARACTER_ROLE_LABELS,
  type AppearanceStatus,
  type Character,
  type CharacterRole,
} from '../../domain/character/character';
import ActionButton from '../../shared/ActionButton';
import { useToastContext } from '../../shared/ToastContext';
import type { ProfileTabHandle } from './profileTabHandle';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import CharacterLoadError from '../../shared/character/CharacterLoadError';
import useCharacterBook, {
  type CharacterBook,
} from '../../shared/character/useCharacterBook';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { theme } from '../../styles/theme';
import { CHARACTER_LIST_COPY, PROFILE_PAGE_COPY } from './copy';

const ROLE_ICONS: Readonly<Record<CharacterRole, string>> = {
  PROTAGONIST: starIcon,
  FRIEND: twoPeopleIcon,
  FAMILY: homeIcon,
  PARTNER: heartIcon,
  COWORKER: briefcaseIcon,
  PET: pawIcon,
  OTHER: ellipsisIcon,
};

const APPEARANCE_NOTICES: Readonly<
  Partial<
    Record<
      AppearanceStatus,
      { readonly badge: string; readonly description: string }
    >
  >
> = {
  PENDING: {
    badge: PROFILE_PAGE_COPY.appearancePending,
    description: CHARACTER_LIST_COPY.appearancePending,
  },
  REJECTED: {
    badge: PROFILE_PAGE_COPY.appearanceRejected,
    description: CHARACTER_LIST_COPY.appearanceRejected,
  },
};

const ADD_CHARACTER_PATH = '/setting/characters/new';

/** 내 프로필의 캐릭터 탭이다. */
const ProfileCharacters = ({
  ref,
}: {
  readonly ref?: Ref<ProfileTabHandle>;
}) => {
  const { request, refreshRequest, reload, refresh } = useCharacterBook();
  const { addToast } = useToastContext();
  useImperativeHandle(ref, (): ProfileTabHandle => ({ refresh }), [refresh]);

  useEffect(() => {
    if (refreshRequest.status === 'error') {
      addToast(
        { type: 'error', message: PROFILE_PAGE_COPY.refreshError },
        2000,
      );
    }
  }, [refreshRequest, addToast]);

  if (request.status === 'success')
    return <CharacterCards book={request.data} />;
  if (request.status === 'error') {
    return (
      <div css={errorStyle}>
        <CharacterLoadError
          message={request.error.message}
          onRetry={(): void => void reload()}
        />
      </div>
    );
  }
  return <LoadingSpinner />;
};

export default ProfileCharacters;

const CharacterCards = ({ book }: { readonly book: CharacterBook }) => {
  const navigate = useNavigate();
  const { characters } = book;
  const max = CHARACTER_LIMITS.maxCharacterCount;

  if (characters.length === 0) {
    return (
      <div css={emptyStyle}>
        <div css={emptyArtStyle}>
          <img src={emptyPersonAndDog} alt="" />
        </div>
        <strong css={emptyTitleStyle}>{CHARACTER_LIST_COPY.emptyTitle}</strong>
        <div css={emptyActionStyle}>
          <ActionButton
            label={CHARACTER_LIST_COPY.emptyAction}
            onClick={(): void =>
              void navigate(ADD_CHARACTER_PATH, { state: FROM_APP_STATE })
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div css={castStyle}>
      <div css={castHeaderStyle}>
        <span css={countStyle}>
          {PROFILE_PAGE_COPY.characterCount(characters.length, max)}
        </span>
        {characters.length >= max ? (
          <button
            type="button"
            css={addStyle}
            disabled
            title={CHARACTER_LIST_COPY.limitReached(max)}
          >
            <span css={addIconStyle} />
            {CHARACTER_LIST_COPY.add}
          </button>
        ) : (
          <Link to={ADD_CHARACTER_PATH} state={FROM_APP_STATE} css={addStyle}>
            <span css={addIconStyle} />
            {CHARACTER_LIST_COPY.add}
          </Link>
        )}
      </div>
      <ul css={cardListStyle}>
        {characters.map((character): ReactElement => (
          <li key={character.id}>
            <CharacterCard character={character} />
          </li>
        ))}
      </ul>
    </div>
  );
};

const CharacterCard = ({ character }: { readonly character: Character }) => {
  const role = CHARACTER_ROLE_LABELS[character.role];
  const aliases = character.aliases.join(', ');
  const notice = APPEARANCE_NOTICES[character.appearanceStatus];
  const isProtagonist = character.role === 'PROTAGONIST';

  return (
    <Link
      to={`/setting/characters/${character.id}`}
      state={FROM_APP_STATE}
      css={[cardStyle, isProtagonist && protagonistCardStyle]}
      aria-label={[character.name, role, aliases, notice?.description]
        .filter(Boolean)
        .join(' · ')}
    >
      <span css={roleIconBoxStyle(isProtagonist)}>
        <span css={roleIconStyle(ROLE_ICONS[character.role])} />
      </span>
      <strong css={nameStyle}>{character.name}</strong>
      <span css={roleStyle}>{role}</span>
      <span css={metaStyle}>
        <span css={aliasStyle} title={aliases}>
          {aliases}
        </span>
        {notice && (
          <span css={noticeStyle} title={notice.description}>
            {notice.badge}
          </span>
        )}
      </span>
    </Link>
  );
};

const errorStyle = css`
  padding: 16px 20px;
`;

const castStyle = css`
  padding: 8px 20px 10px;
`;

const castHeaderStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const countStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
`;

const addStyle = css`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 0;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.brand};
  font-size: 13px;
  font-weight: 620;
  letter-spacing: -0.3px;
  text-decoration: none;
  cursor: pointer;
  &:disabled {
    color: ${theme.colors.foreground.neutralMuted};
    cursor: default;
  }
`;

const addIconStyle = css`
  display: block;
  width: 18px;
  height: 18px;
  background-color: currentColor;
  mask: url(${plusIcon}) center / contain no-repeat;
`;

const cardListStyle = css`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 6px;
`;

const cardStyle = css`
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  grid-template-rows: 27px 18px;
  align-items: center;
  align-content: center;
  gap: 2px 5px;
  height: 70px;
  padding: 8px 10px;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 10px;
  color: ${theme.colors.foreground.neutral};
  text-decoration: none;
`;

const protagonistCardStyle = css`
  border-color: ${theme.colors.stroke.brandWeak};
`;

const roleIconBoxStyle = (isProtagonist: boolean) => css`
  display: grid;
  width: 24px;
  height: 24px;
  border-radius: 7px;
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
  place-items: center;
`;

const roleIconStyle = (icon: string) => css`
  width: 18px;
  height: 18px;
  background-color: currentColor;
  mask: url(${icon}) center / contain no-repeat;
`;

const ellipsisStyle = css`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
`;

const nameStyle = css`
  ${ellipsisStyle};
  font-size: 15px;
  font-weight: 700;
  line-height: 20px;
  letter-spacing: -0.4px;
`;

const roleStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 11px;
  line-height: 17px;
  white-space: nowrap;
`;

const metaStyle = css`
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding-left: 2px;
`;

const aliasStyle = css`
  ${ellipsisStyle};
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  line-height: 17px;
`;

const noticeStyle = css`
  padding: 1px 5px;
  border-radius: 4px;
  background: ${theme.colors.background.brandWeak};
  color: ${theme.colors.foreground.brand};
  font-size: 10px;
  line-height: 14px;
  white-space: nowrap;
`;

const emptyStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16px 20px;
  text-align: center;
`;

/* 1024×1536 원본에서 그림이 있는 (226,382)–(826,962) 영역만 보여준다. */
const emptyArtStyle = css`
  position: relative;
  width: min(200px, 60vw);
  aspect-ratio: 600 / 580;
  overflow: hidden;
  img {
    position: absolute;
    top: -65.862%;
    left: -37.667%;
    width: 170.667%;
    max-width: none;
  }
`;

const emptyTitleStyle = css`
  margin-top: 12px;
  color: ${theme.colors.foreground.neutral};
  font-size: 16px;
  font-weight: 650;
  line-height: 22px;
`;

const emptyActionStyle = css`
  align-self: stretch;
  margin-top: 24px;
`;
