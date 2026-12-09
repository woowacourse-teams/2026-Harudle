import { css } from '@emotion/react';
import type { PieceKind } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { PALETTE_KINDS, PIECE_CATALOG } from '../scene/engine/village';
import { glass, PAPER } from './paper';
import PieceThumb from './PieceThumb';

interface PaletteProps {
  readonly current: PieceKind | null;
  readonly onPick: (kind: PieceKind) => void;
}

// 조각 줄: 스크롤 막대 없이 옆으로 민다. 양 끝을 흐려 더 있다는 것을 알리고, 세워 둔 조각은 빨간 테두리로 표시한다.
const Palette = ({ current, onPick }: PaletteProps) => (
  <div
    role="group"
    aria-label={SANTA_VILLAGE_COPY.tools.palette}
    css={[glass, paletteStyle]}
    onWheel={(event): void => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX))
        return;
      event.currentTarget.scrollLeft += event.deltaY;
    }}
  >
    {PALETTE_KINDS.map((kind) => (
      <button
        key={kind}
        type="button"
        aria-pressed={current === kind}
        onClick={(): void => onPick(kind)}
      >
        <PieceThumb kind={kind} look={null} px={120} />
        {PIECE_CATALOG[kind].name}
      </button>
    ))}
  </div>
);

export default Palette;

const paletteStyle = css`
  display: flex;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 16px;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
  scroll-padding: 0 18px;
  mask-image: linear-gradient(
    90deg,
    transparent,
    #000 20px,
    #000 calc(100% - 20px),
    transparent
  );
  &::-webkit-scrollbar {
    display: none;
  }
  & button {
    appearance: none;
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    width: 68px;
    height: 74px;
    padding: 5px 3px;
    border: 0;
    border-radius: 10px;
    background: ${PAPER.cream};
    color: ${PAPER.ink};
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    scroll-snap-align: start;
    box-shadow:
      0 1px 0 ${PAPER.edge},
      0 2px 5px rgb(30 40 80 / 16%);
    transition: transform 0.12s;
  }
  & button:hover {
    transform: translateY(-3px) rotate(-1.5deg);
  }
  & button[aria-pressed='true'] {
    outline: 3px solid ${PAPER.red};
    outline-offset: -3px;
  }
  & canvas {
    width: auto;
    height: auto;
    max-width: 52px;
    max-height: 44px;
  }
  @media (prefers-reduced-motion: reduce) {
    & button {
      transition: none;
    }
  }
`;
