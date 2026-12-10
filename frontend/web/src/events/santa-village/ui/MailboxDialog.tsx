import { css } from '@emotion/react';
import { useState } from 'react';
import type { LetterId, Mailbox } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { PIECE_CATALOG } from '../scene/engine/village';
import Comic from './Comic';
import PieceThumb from './PieceThumb';
import { dialogHeadStyle, PAPER, PaperDialog, paperButton } from './paper';

const COPY = SANTA_VILLAGE_COPY.mailbox;
const CARD_GAP = 12;

interface MailboxDialogProps {
  readonly open: boolean;
  readonly owner: string;
  readonly mailbox: Mailbox | null;
  readonly dDay: number;
  readonly onClose: () => void;
  readonly onFocus: (letterId: LetterId) => void;
}

const MailboxDialog = ({
  open,
  owner,
  mailbox,
  dDay,
  onClose,
  onFocus,
}: MailboxDialogProps) => {
  const [page, setPage] = useState(0);
  const letters = mailbox?.letters ?? [];

  return (
    <PaperDialog open={open} labelledBy="santa-mail" onClose={onClose} wide>
      <div css={dialogHeadStyle}>
        <h2 id="santa-mail">{COPY.heading(owner, letters.length)}</h2>
        <button type="button" css={paperButton} onClick={onClose}>
          {COPY.close}
        </button>
      </div>
      {mailbox && !mailbox.opened && letters.length > 0 && (
        <p css={lockStyle}>{COPY.lock(dDay)}</p>
      )}
      {letters.length === 0 && <p>{COPY.empty}</p>}
      {mailbox && !mailbox.opened && letters.length > 0 && (
        <div css={sealedStyle}>
          {mailbox.letters.map((letter) => (
            <button
              key={letter.letterId}
              type="button"
              css={envelopeStyle}
              data-new={letter.isNew}
              aria-label={COPY.sealedLabel(
                letter.senderName,
                PIECE_CATALOG[letter.kind].name,
              )}
              onClick={(): void => onFocus(letter.letterId)}
            >
              <i>{COPY.seal}</i>
              <span>
                <span>
                  <small>{COPY.from}</small>
                  <b>{letter.senderName}</b>
                </span>
                <PieceThumb kind={letter.kind} look={letter.look} px={120} />
              </span>
            </button>
          ))}
        </div>
      )}
      {mailbox?.opened && letters.length > 0 && (
        <>
          <div
            css={openedStyle}
            onScroll={(event): void => {
              const box = event.currentTarget;
              const width = box.firstElementChild?.clientWidth ?? 1;
              setPage(Math.round(box.scrollLeft / (width + CARD_GAP)));
            }}
          >
            {mailbox.letters.map((letter) => (
              <article key={letter.letterId}>
                {letter.isNew && <span>{COPY.newTag}</span>}
                <header>
                  <PieceThumb kind={letter.kind} look={letter.look} px={96} />
                  <div>
                    <b>
                      {SANTA_VILLAGE_COPY.letter.whose(
                        letter.senderName,
                        PIECE_CATALOG[letter.kind].name,
                      )}
                    </b>
                    <h3>{SANTA_VILLAGE_COPY.letter.title(letter.title)}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={(): void => onFocus(letter.letterId)}
                  >
                    {COPY.goTo}
                  </button>
                </header>
                <Comic
                  open
                  imageUrl={letter.comic?.imageUrl ?? null}
                  title={SANTA_VILLAGE_COPY.letter.title(letter.title)}
                />
              </article>
            ))}
          </div>
          {letters.length > 1 && (
            <div css={dotsStyle} aria-hidden="true">
              {letters.map((letter, index) => (
                <i key={letter.letterId} data-on={index === page} />
              ))}
            </div>
          )}
        </>
      )}
    </PaperDialog>
  );
};

export default MailboxDialog;

const lockStyle = css`
  align-self: flex-start;
  margin: -2px 0 12px;
  padding: 5px 12px;
  border-radius: 14px;
  background: ${PAPER.tan};
  font-size: 12.5px;
  font-weight: 700;
  color: ${PAPER.muted};
`;

const sealedStyle = css`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px 12px;
  padding: 6px 4px 10px;
  overflow-y: auto;
`;

const envelopeStyle = css`
  appearance: none;
  position: relative;
  display: block;
  aspect-ratio: 4 / 3;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 10px;
  color: ${PAPER.ink};
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: linear-gradient(${PAPER.cream}, #f4e8d2);
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 5px 12px rgb(58 36 24 / 18%);
  transition: transform 0.15s;
  &:nth-of-type(odd) {
    transform: rotate(-1.2deg);
  }
  &:nth-of-type(even) {
    transform: rotate(1deg);
  }
  &:hover,
  &:active {
    transform: translateY(-3px);
  }
  &::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 56%;
    background: linear-gradient(#f3e3c5, #e9d4ad);
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  & i {
    position: absolute;
    top: 52%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin: -18px 0 0 -18px;
    border-radius: 50%;
    color: #fbe9d8;
    font-size: 13px;
    font-style: normal;
    font-weight: 800;
    background: radial-gradient(circle at 35% 30%, #d9534a, #a82a24);
    box-shadow:
      0 2px 4px rgb(58 20 16 / 40%),
      inset 0 0 0 3px rgb(143 42 38 / 55%);
  }
  /* 글과 조각 그림을 아래 한 줄에 나란히 두어, 이름은 그림이 실제로 차지한 폭을 뺀 만큼만 쓴다. */
  & > span {
    position: absolute;
    right: 8px;
    bottom: 8px;
    left: 10px;
    display: flex;
    align-items: flex-end;
    gap: 5px;
    height: 40%;
  }
  & > span > span:first-child {
    flex: 1;
    min-width: 0;
    margin-bottom: 1px;
  }
  & > span > span:last-child {
    display: contents;
  }
  & canvas {
    flex: none;
    width: auto;
    height: auto;
    max-width: 45%;
    max-height: 100%;
    transform: rotate(6deg);
    filter: drop-shadow(0 2px 2px rgb(58 36 24 / 30%));
  }
  & small {
    display: block;
    width: fit-content;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1.2;
    color: ${PAPER.faint};
  }
  & b {
    display: block;
    overflow: hidden;
    font-size: 14px;
    line-height: 1.3;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  &[data-new='true']::after {
    content: '${COPY.newTag}';
    position: absolute;
    top: 8px;
    left: 8px;
    padding: 2px 8px;
    border-radius: 10px;
    background: ${PAPER.red};
    color: #fff;
    font-size: 10.5px;
    font-weight: 800;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const openedStyle = css`
  display: flex;
  gap: ${CARD_GAP}px;
  padding: 12px 2px 6px;
  overflow: auto hidden;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
  & article {
    position: relative;
    flex: 0 0 100%;
    box-sizing: border-box;
    padding: 14px 12px 12px;
    border-radius: 16px;
    background: ${PAPER.sheet};
    scroll-snap-align: center;
    box-shadow:
      0 1px 0 ${PAPER.edge},
      0 4px 12px rgb(58 36 24 / 12%);
  }
  & header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }
  & header canvas {
    width: auto;
    height: 44px;
  }
  & header div {
    flex: 1;
    min-width: 0;
  }
  & header b {
    display: block;
    font-size: 15px;
    line-height: 1.35;
  }
  & h3 {
    margin: 4px 0 0;
    overflow: hidden;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.35;
    color: ${PAPER.muted};
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  & article > span {
    position: absolute;
    top: -9px;
    left: 12px;
    padding: 0 9px;
    border-radius: 10px;
    background: ${PAPER.red};
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    line-height: 20px;
    transform: rotate(-3deg);
    box-shadow: 0 2px 4px rgb(58 20 16 / 25%);
  }
  & header button {
    ${paperButton};
    flex: none;
    height: 32px;
    padding: 0 12px;
    border-radius: 16px;
    background: ${PAPER.tan};
    font-size: 12.5px;
    box-shadow: none;
  }
`;

const dotsStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding-top: 10px;
  & i {
    width: 7px;
    height: 7px;
    border-radius: 4px;
    background: #dccdb0;
    transition:
      width 0.2s,
      background-color 0.2s;
  }
  & i[data-on='true'] {
    width: 18px;
    background: ${PAPER.red};
  }
`;
