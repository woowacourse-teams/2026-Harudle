import { css } from '@emotion/react';
import closeIcon from '../../../assets/icons/bottom-sheet-close.svg';
import chevronIcon from '../../../assets/icons/chevron-right.svg';
import { SANTA_VILLAGE_COPY } from '../copy';
import { ENTRY_COLORS } from './colors';
import type { EntryTarget, EntryText } from './entry';
import EntryPress from './EntryPress';
import mailboxImage from './mailbox.webp';

const COPY = SANTA_VILLAGE_COPY.entry;

interface EntryBandProps {
  readonly text: EntryText | null;
  readonly target: EntryTarget | null;
  readonly onInstall: () => void;
  // 마을 주인에게는 닫기 단추를 주지 않는다.
  readonly onHide: (() => void) | null;
}

const EntryBand = ({ text, target, onInstall, onHide }: EntryBandProps) => (
  <section css={bandStyle} aria-label={COPY.title}>
    <EntryPress target={target} onInstall={onInstall} css={pressStyle}>
      <img src={mailboxImage} alt="" css={iconStyle} />
      <span css={[textStyle, !text && pendingStyle]}>
        <strong>{text?.title ?? COPY.band.mine}</strong>
        <span>{text?.line ?? COPY.invite}</span>
      </span>
      <img src={chevronIcon} alt="" width={20} height={20} />
    </EntryPress>
    {onHide && (
      <button
        type="button"
        css={hideStyle}
        aria-label={COPY.hide}
        onClick={onHide}
      >
        <img src={closeIcon} alt="" width={16} height={16} />
      </button>
    )}
  </section>
);

export default EntryBand;

const bandStyle = css`
  position: relative;
  padding: 12px 0;
`;

const pressStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  height: 64px;
  padding: 0 44px 0 14px;
  border: 1px solid ${ENTRY_COLORS.edge};
  border-radius: 16px;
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

const iconStyle = css`
  flex-shrink: 0;
  height: 40px;
`;

const textStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;

  & strong {
    color: ${ENTRY_COLORS.fir};
    font-size: 16px;
    font-weight: 800;
    line-height: 22px;
  }

  & span {
    overflow: hidden;
    color: ${ENTRY_COLORS.muted};
    font-size: 13px;
    line-height: 18px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const pendingStyle = css`
  visibility: hidden;
`;

const hideStyle = css`
  position: absolute;
  top: 26px;
  right: 2px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;
