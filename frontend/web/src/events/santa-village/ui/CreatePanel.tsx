import { css } from '@emotion/react';
import {
  MAIN_KINDS,
  type LookValue,
  type MainKind,
  type MainPiece,
} from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { PIECE_CATALOG } from '../scene/engine/village';
import OptionRow from './OptionRow';
import { card, PAPER, PAPER_RED_URL } from './paper';
import PieceThumb from './PieceThumb';

const COPY = SANTA_VILLAGE_COPY.create;

interface CreatePanelProps {
  readonly main: MainPiece;
  readonly saving: boolean;
  readonly onKind: (kind: MainKind) => void;
  readonly onLook: (key: string, value: LookValue) => void;
  readonly onStart: () => void;
}

// 마을 만들기: 아래에 붙는 판. 고르는 대로 위의 마을 한가운데에 바로 선다.
const CreatePanel = ({
  main,
  saving,
  onKind,
  onLook,
  onStart,
}: CreatePanelProps) => (
  <section aria-labelledby="santa-create" css={panelStyle}>
    <h2 id="santa-create">{COPY.heading}</h2>
    <p>{COPY.description}</p>
    <div role="group" aria-label={COPY.kinds} css={kindsStyle}>
      {MAIN_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={main.kind === kind}
          onClick={(): void => onKind(kind)}
        >
          <PieceThumb kind={kind} look={null} px={120} />
          {PIECE_CATALOG[kind].name}
        </button>
      ))}
    </div>
    <div css={partsStyle}>
      {PIECE_CATALOG[main.kind].parts.map((part) => (
        <OptionRow
          key={`${main.kind}-${part.key}`}
          label={part.label}
          swatch={part.swatch}
          options={part.options}
          selected={main.look[part.key]}
          onChoose={(value): void => onLook(part.key, value)}
        />
      ))}
    </div>
    <button type="button" disabled={saving} css={startStyle} onClick={onStart}>
      {COPY.start}
    </button>
  </section>
);

export default CreatePanel;

const panelStyle = css`
  ${card};
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  left: 16px;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 520px;
  margin: 0 auto;
  padding: 14px;
  & h2 {
    margin: 0;
    font-size: 18px;
  }
  & > p {
    margin: -6px 0 0;
    font-size: 12.5px;
    color: ${PAPER.muted};
  }
`;

const kindsStyle = css`
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
  & button {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    height: 86px;
    padding: 6px 2px;
    border: 2px solid transparent;
    border-radius: 12px;
    background: ${PAPER.cream};
    color: ${PAPER.ink};
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 1px 0 ${PAPER.edge};
  }
  & button[aria-pressed='true'] {
    border-color: ${PAPER.red};
    background: #fff;
  }
  & canvas {
    width: auto;
    max-width: 100%;
    height: 48px;
  }
`;

const partsStyle = css`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 138px;
  & > div {
    flex-wrap: wrap;
  }
`;

const startStyle = css`
  appearance: none;
  height: 56px;
  margin-bottom: 4px;
  border: 0;
  border-radius: 14px;
  background:
    url(${PAPER_RED_URL}) center / 256px,
    ${PAPER.red};
  color: #fbf6ea;
  font: inherit;
  font-size: 18px;
  font-weight: 800;
  cursor: pointer;
  box-shadow:
    0 0 0 1px rgb(92 26 20 / 85%),
    0 4px 0 ${PAPER.redDeep};
  &:active {
    transform: translateY(3px);
    box-shadow:
      0 0 0 1px rgb(92 26 20 / 85%),
      0 1px 0 ${PAPER.redDeep};
  }
  &:disabled {
    opacity: 0.7;
    cursor: default;
  }
`;
