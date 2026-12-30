import { css } from '@emotion/react';
import { useState } from 'react';
import { PIECE_SIZES, type PieceChoice } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { PIECE_CATALOG } from '../scene/engine/village';
import OptionRow from './OptionRow';
import { PAPER, paperButton } from './paper';

const COPY = SANTA_VILLAGE_COPY.tools;
const TURN_STEP = 15;

interface PieceToolsProps {
  readonly name: string;
  // 친구는 조각 줄을 늘 보므로 닫기 단추가 없다.
  readonly done?: { readonly label: string; readonly onClick: () => void };
  readonly yawDeg: number;
  readonly onTurn: (deg: number) => void;
  // 친구가 세워 둔 조각만 색과 크기를 바꾼다. 주인은 옮기고 돌리기만 한다.
  readonly choice?: PieceChoice;
  readonly onChoice?: (choice: PieceChoice) => void;
}

const wrap = (deg: number): number =>
  deg > 180 ? deg - 360 : deg < -180 ? deg + 360 : deg;

const PieceTools = ({
  name,
  done,
  yawDeg,
  onTurn,
  choice,
  onChoice,
}: PieceToolsProps) => {
  const [deg, setDeg] = useState(yawDeg);
  const turn = (next: number): void => {
    setDeg(next);
    onTurn(next);
  };
  const parts = choice
    ? PIECE_CATALOG[choice.kind].parts.filter((part) => part.pick)
    : [];

  return (
    <div css={toolsStyle}>
      <b>{name}</b>
      {done && (
        <button type="button" css={paperButton} onClick={done.onClick}>
          {done.label}
        </button>
      )}
      {choice && onChoice && (
        <div css={colorsStyle}>
          {parts.map((part) => (
            <OptionRow
              key={part.key}
              label={part.label}
              swatch={part.swatch}
              options={part.options}
              selected={choice.look[part.key]}
              onChoose={(value): void =>
                onChoice({
                  ...choice,
                  look: { ...choice.look, [part.key]: value },
                })
              }
            />
          ))}
          <OptionRow
            label={COPY.size}
            swatch={false}
            options={PIECE_SIZES.map((size) => ({
              label: COPY.sizes[size],
              value: size,
            }))}
            selected={choice.size}
            onChoose={(value): void => {
              const size = PIECE_SIZES.find((item): boolean => item === value);
              if (size) onChoice({ ...choice, size });
            }}
          />
        </div>
      )}
      <div css={spinStyle}>
        <button
          type="button"
          css={paperButton}
          aria-label={COPY.turnLeft}
          onClick={(): void => turn(wrap(deg - TURN_STEP))}
        >
          ↺
        </button>
        <input
          type="range"
          min={-180}
          max={180}
          step={1}
          value={deg}
          aria-label={COPY.turn}
          onChange={(event): void => turn(Number(event.target.value))}
        />
        <button
          type="button"
          css={paperButton}
          aria-label={COPY.turnRight}
          onClick={(): void => turn(wrap(deg + TURN_STEP))}
        >
          ↻
        </button>
      </div>
    </div>
  );
};

export default PieceTools;

const toolsStyle = css`
  display: flex;
  flex-wrap: wrap;
  min-height: 0;
  overflow-y: auto;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  padding: 10px;
  border-radius: 10px;
  background: ${PAPER.cream};
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 6px 16px rgb(30 40 80 / 22%);
  & > b {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  & > button {
    height: 44px;
    min-width: 44px;
    font-size: 13px;
  }
`;

const colorsStyle = css`
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 2px 2px 4px;
`;

const spinStyle = css`
  display: flex;
  flex: 1 1 100%;
  align-items: center;
  gap: 8px;
  & button {
    height: 44px;
    min-width: 44px;
    padding: 0;
    font-size: 22px;
  }
  & input {
    flex: 1 1 auto;
    min-width: 0;
    height: 44px;
    margin: 0;
    accent-color: ${PAPER.red};
    touch-action: pan-y;
  }
`;
