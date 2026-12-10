import { css } from '@emotion/react';
import chevronIcon from '../../../assets/icons/chevron-right.svg';
import { SANTA_VILLAGE_COPY } from '../copy';
import { ENTRY_COLORS } from './colors';
import type { EntryTarget, EntryText } from './entry';
import EntryPress from './EntryPress';
import mailboxImage from './mailbox.webp';
import unfoldIcon from './unfold.svg';

const COPY = SANTA_VILLAGE_COPY.entry;

interface EntryBandProps {
  readonly text: EntryText | null;
  readonly target: EntryTarget | null;
  readonly onInstall: () => void;
  readonly onUnfold: () => void;
}

const EntryBand = ({ text, target, onInstall, onUnfold }: EntryBandProps) => (
  <section css={bandStyle} aria-label={COPY.title}>
    <EntryPress target={target} onInstall={onInstall} css={pressStyle}>
      <img src={mailboxImage} alt="" css={iconStyle} />
      <span css={[textStyle, !text && pendingStyle]}>
        <strong>{text?.title ?? COPY.band.mine}</strong>
        <span>{text?.line ?? COPY.invite}</span>
      </span>
      <img src={chevronIcon} alt="" width={20} height={20} />
    </EntryPress>
    <button
      type="button"
      css={unfoldStyle}
      aria-label={COPY.unfold}
      onClick={onUnfold}
    >
      <img src={unfoldIcon} alt="" width={20} height={20} />
    </button>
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

// 띠 링크의 오른쪽 여백(44px) 자리에 올려 화살표와 겹치지 않게 한다.
const unfoldStyle = css`
  position: absolute;
  top: 22px;
  right: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;
