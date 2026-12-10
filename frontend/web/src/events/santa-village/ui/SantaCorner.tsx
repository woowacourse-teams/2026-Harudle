import { css, keyframes } from '@emotion/react';
import { SANTA_VILLAGE_COPY } from '../copy';
import { card, PAPER } from './paper';
import PieceThumb from './PieceThumb';

const COPY = SANTA_VILLAGE_COPY.santa;

interface SantaCornerProps {
  // 0부터 단계 수까지. 단계 수와 같으면 다 그렸다.
  readonly stage: number;
  // 다 그리기 전에 오래 걸리고 있다. 마지막 단계 대신 기다려 달라고 알린다.
  readonly slow: boolean;
}

const SantaCorner = ({ stage, slow }: SantaCornerProps) => {
  const total = COPY.steps.length;
  const done = stage >= total;
  return (
    <div aria-live="polite" css={[cornerStyle, done && doneStyle]}>
      <div css={artStyle}>
        <PieceThumb kind="santa" look={null} px={220} />
      </div>
      <div css={sayStyle}>
        <b>{done ? COPY.done : COPY.drawing}</b>
        <span>
          {done
            ? COPY.doneStep
            : slow
              ? COPY.slow
              : COPY.step(stage + 1, total, COPY.steps[stage] ?? '')}
        </span>
        <div css={giftsStyle} aria-hidden="true">
          {COPY.steps.map((step, index) => (
            <span
              key={step}
              data-state={
                index < stage ? 'on' : index === stage ? 'now' : 'off'
              }
            >
              <PieceThumb kind="gifts" look={null} px={72} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SantaCorner;

const slideIn = keyframes`
  from { transform: translateX(-130%) rotate(-14deg); }
  to { transform: none; }
`;
const rock = keyframes`
  from { transform: rotate(-7deg); }
  to { transform: rotate(7deg); }
`;
const hop = keyframes`
  from { transform: translateY(0) rotate(-4deg); }
  to { transform: translateY(-9px) rotate(4deg); }
`;

const cornerStyle = css`
  position: fixed;
  top: calc(70px + env(safe-area-inset-top));
  left: 12px;
  z-index: 6;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  max-width: calc(100vw - 84px);
  pointer-events: none;
  animation: ${slideIn} 0.7s cubic-bezier(0.3, 1.5, 0.5, 1) both;
  & canvas {
    display: block;
    width: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    &,
    & canvas {
      animation: none !important;
    }
  }
`;

const artStyle = css`
  & canvas {
    height: 92px;
    transform-origin: 50% 100%;
    animation: ${rock} 1.5s ease-in-out infinite alternate;
  }
`;

const doneStyle = css`
  & > div:first-of-type canvas {
    animation: ${hop} 0.55s ease-in-out infinite alternate;
  }
`;

const sayStyle = css`
  ${card};
  position: relative;
  margin: 0 0 22px 6px;
  padding: 9px 12px 8px;
  outline: 2px solid ${PAPER.red};
  &::before {
    content: '';
    position: absolute;
    bottom: 14px;
    left: -9px;
    width: 14px;
    height: 14px;
    background: ${PAPER.card};
    border-bottom: 2px solid ${PAPER.red};
    border-left: 2px solid ${PAPER.red};
    transform: rotate(45deg);
  }
  & b {
    position: relative;
    display: block;
    font-size: 13px;
  }
  & > span {
    position: relative;
    display: block;
    font-size: 12px;
    font-weight: 700;
    color: ${PAPER.red};
    white-space: pre-line;
  }
`;

const giftsStyle = css`
  position: relative;
  display: flex;
  gap: 6px;
  margin-top: 6px;
  & canvas {
    height: 24px;
    transform-origin: 50% 100%;
  }
  & [data-state='off'] canvas {
    opacity: 0.25;
  }
  & [data-state='now'] canvas {
    animation: ${rock} 0.8s ease-in-out infinite alternate;
  }
`;
