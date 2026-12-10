import { css } from '@emotion/react';
import arrowIcon from '../../../assets/icons/arrow-right.svg';
import chevronIcon from '../../../assets/icons/feed-category-chevron.svg';
import { theme } from '../../../styles/theme';
import { SANTA_VILLAGE_COPY } from '../copy';
import { daysUntil } from '../session';
import { ENTRY_COLORS } from './colors';
import { MAILBOX_OPENS_AT, type CardText, type EntryTarget } from './entry';
import EntryPress from './EntryPress';
import foldIcon from './fold.svg';
import letterIcon from './letter.svg';
import snowImage from './snow.svg';
import starsImage from './stars.svg';
import treeImage from './tree.webp';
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
}: EntryCardProps) => {
  const dDay = daysUntil(MAILBOX_OPENS_AT);

  return (
    <section css={cardStyle} aria-label={COPY.title}>
      <header css={headerStyle}>
        <span css={avatarStyle}>
          <img src={treeImage} alt="" />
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
          <img src={foldIcon} alt="" width={20} height={20} />
        </button>
      </header>
      <EntryPress target={target} onInstall={onInstall} css={pressStyle}>
        <span css={frameStyle}>
          <img src={villageImage} alt="" css={sceneStyle} />
          <img src={snowImage} alt="" css={snowStyle} />
          <img src={starsImage} alt="" css={starsStyle} />
          <span css={[bodyStyle, !text && pendingStyle]}>
            {!opened && (
              <span css={dateStyle}>
                {COPY.chip}
                {dDay > 0 && <span css={countStyle}>{COPY.dDay(dDay)}</span>}
              </span>
            )}
            <strong css={titleStyle}>{text?.title ?? COPY.title}</strong>
            <span css={lineStyle}>
              <img src={letterIcon} alt="" width={17} height={17} />
              {text?.line ?? COPY.invite}
            </span>
          </span>
          <span css={[ctaStyle, !text && pendingStyle]}>
            {text?.cta ?? COPY.view}
            <img src={arrowIcon} alt="" width={17} height={17} />
          </span>
        </span>
      </EntryPress>
    </section>
  );
};

export default EntryCard;

const cardStyle = css`
  position: relative;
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
    width: 100%;
    height: 100%;
    object-fit: cover;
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

// 카드 전체를 덮는 누름 영역 위로 올려 접기 단추만 접히게 한다.
const foldStyle = css`
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -4px -12px -4px 0;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;

const pressStyle = css`
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: none;
  color: ${theme.colors.foreground.onBrand};
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  /* 머리 줄을 눌러도 같은 곳으로 가도록 누름 영역을 카드 전체로 펼친다. */
  &::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  &:disabled {
    cursor: default;
  }

  &:not(:disabled):active > span > :last-child {
    transform: translateY(1px) scale(0.99);
  }
`;

const frameStyle = css`
  position: relative;
  isolation: isolate;
  display: block;
  aspect-ratio: 5 / 6;
  border-radius: 18px;
  overflow: hidden;
  background: ${ENTRY_COLORS.night};

  /* 사진 위의 글이 읽히도록 위와 아래를 어둡게 덮는다. */
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      #142533f0 0%,
      #142533c9 18%,
      #1d2a3830 42%,
      transparent 53%,
      #19282b16 73%,
      #172728ad 100%
    );
    pointer-events: none;
  }
`;

const sceneStyle = css`
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const snowStyle = css`
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  pointer-events: none;
  animation: santa-village-entry-snow 5s ease-in-out infinite alternate;

  @keyframes santa-village-entry-snow {
    to {
      transform: translate(2px, 6px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const starsStyle = css`
  position: absolute;
  top: 0;
  right: 8px;
  z-index: 1;
  width: 79px;
  height: 99px;
`;

const bodyStyle = css`
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 26px 21px;
`;

const pendingStyle = css`
  visibility: hidden;
`;

const dateStyle = css`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 11px;
  color: ${ENTRY_COLORS.starlight};
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
`;

const countStyle = css`
  padding-left: 8px;
  border-left: 1px solid rgb(225 200 150 / 51%);
  font-weight: 700;
  letter-spacing: 0.035em;
`;

const titleStyle = css`
  margin-bottom: 7px;
  font-size: 35px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.065em;
`;

const lineStyle = css`
  display: flex;
  align-items: center;
  gap: 6px;
  color: ${ENTRY_COLORS.snow};
  font-size: 15px;
  font-weight: 500;
  line-height: 20px;
  letter-spacing: -0.035em;
`;

const ctaStyle = css`
  position: absolute;
  bottom: 18px;
  left: 50%;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  min-width: 216px;
  height: 46px;
  padding: 0 24px;
  border: 1px solid rgb(255 255 255 / 65%);
  border-radius: 16px;
  background: rgb(22 31 42 / 67%);
  box-shadow: 0 3px 10px rgb(16 22 29 / 12%);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.04em;
  white-space: nowrap;
  translate: -50% 0;
  transition: transform 120ms ease-out;

  @supports (
    (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))
  ) {
    background: rgb(255 255 255 / 11%);
    -webkit-backdrop-filter: blur(9px) brightness(0.36);
    backdrop-filter: blur(9px) brightness(0.36);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;
