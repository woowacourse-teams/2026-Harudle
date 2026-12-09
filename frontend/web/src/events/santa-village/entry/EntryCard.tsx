import { css } from '@emotion/react';
import arrowIcon from '../../../assets/icons/arrow-right.svg';
import closeIcon from '../../../assets/icons/bottom-sheet-close.svg';
import calendarIcon from '../../../assets/icons/event-available.svg';
import chevronIcon from '../../../assets/icons/feed-category-chevron.svg';
import { theme } from '../../../styles/theme';
import { SANTA_VILLAGE_COPY } from '../copy';
import { ENTRY_COLORS } from './colors';
import type { CardText, EntryTarget } from './entry';
import EntryPress from './EntryPress';
import mailboxImage from './mailbox.webp';
import villageImage from './village.webp';

const COPY = SANTA_VILLAGE_COPY.entry;

interface EntryCardProps {
  readonly text: CardText | null;
  readonly target: EntryTarget | null;
  readonly opened: boolean;
  readonly onInstall: () => void;
  readonly onFold: () => void;
}

const EntryCard = ({
  text,
  target,
  opened,
  onInstall,
  onFold,
}: EntryCardProps) => (
  <section css={cardStyle} aria-label={COPY.title}>
    <header css={headerStyle}>
      <span css={avatarStyle}>
        <img src={mailboxImage} alt="" />
      </span>
      <span css={authorStyle}>{COPY.author}</span>
      <img src={chevronIcon} alt="" />
      <span css={categoryStyle}>{COPY.category}</span>
      <span css={metaStyle}>{COPY.meta}</span>
      <button
        type="button"
        css={foldStyle}
        aria-label={COPY.fold}
        onClick={onFold}
      >
        <img src={closeIcon} alt="" width={20} height={20} />
      </button>
    </header>
    <EntryPress target={target} onInstall={onInstall} css={pressStyle}>
      <span css={pictureStyle}>
        <img src={villageImage} alt="" />
        {!opened && (
          <span css={chipStyle}>
            <img src={calendarIcon} alt="" width={16} height={16} />
            {COPY.chip}
          </span>
        )}
      </span>
      <span css={[bodyStyle, !text && pendingStyle]}>
        <strong css={titleStyle}>{text?.title ?? COPY.title}</strong>
        <span css={lineStyle}>{text?.line ?? COPY.invite}</span>
        <span css={ctaStyle}>
          {text?.cta ?? COPY.view}
          <img src={arrowIcon} alt="" width={20} height={20} />
        </span>
      </span>
    </EntryPress>
  </section>
);

export default EntryCard;

const cardStyle = css`
  display: flex;
  flex-direction: column;
  padding: 12px 0;
`;

const headerStyle = css`
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  margin-bottom: 14px;
  color: ${theme.colors.foreground.neutral};
  white-space: nowrap;
`;

const avatarStyle = css`
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  margin-right: 4px;
  border-radius: 50%;
  background: ${ENTRY_COLORS.paper};
  overflow: hidden;

  & img {
    height: 28px;
  }
`;

const authorStyle = css`
  font-size: 16px;
  font-weight: 700;
  line-height: 21px;
`;

const categoryStyle = css`
  font-size: 16px;
  font-weight: 600;
  line-height: 22px;
`;

const metaStyle = css`
  flex: 1;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  line-height: 18px;
`;

const foldStyle = css`
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-right: -8px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;

const pressStyle = css`
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 0;
  border: 1px solid ${ENTRY_COLORS.edge};
  border-radius: 16px;
  overflow: hidden;
  background: ${ENTRY_COLORS.paper};
  color: ${ENTRY_COLORS.ink};
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

const pictureStyle = css`
  position: relative;
  display: block;

  & > img {
    display: block;
    width: 100%;
    aspect-ratio: 8 / 7;
    object-fit: cover;
  }
`;

const chipStyle = css`
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 999px;
  background: ${ENTRY_COLORS.chip};
  color: ${ENTRY_COLORS.ink};
  font-size: 13px;
  font-weight: 700;
  line-height: 18px;
`;

const bodyStyle = css`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 16px 18px;
`;

const pendingStyle = css`
  visibility: hidden;
`;

const titleStyle = css`
  color: ${ENTRY_COLORS.fir};
  font-size: 22px;
  font-weight: 800;
  line-height: 30px;
`;

const lineStyle = css`
  color: ${ENTRY_COLORS.muted};
  font-size: 14px;
  line-height: 20px;
`;

const ctaStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  margin-top: 8px;
  padding: 0 16px;
  border-radius: 999px;
  background: ${ENTRY_COLORS.fir};
  color: ${theme.colors.foreground.onBrand};
  font-size: 16px;
  font-weight: 700;
`;
