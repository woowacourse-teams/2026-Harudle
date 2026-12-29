import { css, keyframes } from '@emotion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { paperRedUrl } from '../scene/engine/village';

// 이벤트만의 종이 색. 하루들 토큰과 섞지 않고 프로토타입의 종이 공예 색을 그대로 쓴다.
export const PAPER = {
  card: '#f6efe2',
  ink: '#3a2418',
  edge: '#d9ccb0',
  red: '#c0392f',
  redDeep: '#8f2a26',
  cream: '#fffaf0',
  sheet: '#fffdf8',
  muted: '#6b5a4a',
  faint: '#b3a48c',
  line: '#eadfc8',
  tan: '#f1e2c6',
  glass: 'rgb(255 252 246 / 46%)',
  glassEdge: 'rgb(255 255 255 / 60%)',
  font: 'Pretendard, system-ui, -apple-system, sans-serif',
} as const;

export const PAPER_RED_URL = paperRedUrl();

export const glass = css`
  background: var(--village-glass, ${PAPER.glass});
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  backdrop-filter: blur(14px) saturate(1.3);
  border: 1px solid ${PAPER.glassEdge};
  box-shadow: 0 4px 16px rgb(30 40 80 / 18%);
`;

export const card = css`
  background: ${PAPER.card};
  border-radius: 12px;
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 6px 16px rgb(30 40 80 / 28%);
`;

export const paperButton = css`
  appearance: none;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: ${PAPER.cream};
  color: ${PAPER.ink};
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 1px 0 ${PAPER.edge};
  &:focus-visible {
    outline: 3px solid #3d5fc4;
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

export const primaryButton = css`
  ${paperButton};
  background: ${PAPER.red};
  color: #fff;
  box-shadow: 0 1px 0 ${PAPER.redDeep};
`;

export const plainButton = css`
  ${paperButton};
  background: transparent;
  box-shadow: none;
  text-decoration: underline;
`;

export const bigButton = css`
  appearance: none;
  display: flex;
  flex: 1 1 100%;
  align-items: center;
  justify-content: center;
  gap: 12px;
  height: 70px;
  margin-bottom: 4px;
  padding: 0 18px;
  border: 0;
  border-radius: 14px 17px 15px 18px;
  color: #fbf6ea;
  font: inherit;
  font-size: 21px;
  font-weight: 800;
  letter-spacing: -0.01em;
  cursor: pointer;
  background:
    url(${PAPER_RED_URL}) center / 256px,
    ${PAPER.red};
  box-shadow:
    inset 1px 1px 0 rgb(255 214 196 / 60%),
    0 0 0 1px rgb(92 26 20 / 85%),
    0 5px 0 ${PAPER.redDeep},
    0 5px 0 1px rgb(92 26 20 / 85%),
    3px 9px 4px rgb(58 36 24 / 38%),
    8px 18px 20px rgb(30 40 80 / 26%);
  transition:
    transform 0.12s,
    box-shadow 0.12s;
  &:active {
    transform: translateY(4px);
    box-shadow:
      inset 1px 1px 0 rgb(255 214 196 / 60%),
      0 0 0 1px rgb(92 26 20 / 85%),
      0 1px 0 ${PAPER.redDeep},
      0 1px 0 1px rgb(92 26 20 / 85%),
      1px 3px 2px rgb(58 36 24 / 38%);
  }
  & canvas {
    width: auto;
    height: 48px;
    transform: rotate(-7deg);
    filter: drop-shadow(1px 2px 1px rgb(58 20 16 / 50%));
    transition: transform 0.25s cubic-bezier(0.3, 1.5, 0.5, 1);
  }
  &:hover canvas {
    transform: rotate(5deg);
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    & canvas {
      transition: none;
    }
  }
`;

interface PaperCanvasProps {
  readonly draw: () => HTMLCanvasElement;
  readonly className?: string;
}

export const PaperCanvas = ({ draw, className }: PaperCanvasProps) => {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect((): void => {
    ref.current?.replaceChildren(draw());
  }, [draw]);
  return (
    <span
      ref={ref}
      className={className}
      css={canvasHostStyle}
      aria-hidden="true"
    />
  );
};

const canvasHostStyle = css`
  display: grid;
  flex: none;
  place-items: center;
`;

interface PaperDialogProps {
  readonly open: boolean;
  readonly labelledBy: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly wide?: boolean;
  // 마을을 흐리게 가리고 가운데에서 살짝 커지며 떠오른다.
  readonly pop?: boolean;
}

export const PaperDialog = ({
  open,
  labelledBy,
  onClose,
  children,
  wide = false,
  pop = false,
}: PaperDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect((): void => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      css={[dialogStyle, wide && wideDialogStyle, pop && popDialogStyle]}
      onCancel={(event): void => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && children}
    </dialog>
  );
};

const dialogStyle = css`
  box-sizing: border-box;
  /* 화면 아래가 가려졌으면 보이는 영역 가운데에 놓는다. */
  bottom: var(--village-cover, 0px);
  width: min(360px, calc(100vw - 48px));
  max-height: calc(86vh - var(--village-cover, 0px));
  padding: 18px;
  border: 0;
  border-radius: 14px;
  background: ${PAPER.card};
  color: ${PAPER.ink};
  font-family: ${PAPER.font};
  font-size: 14px;
  box-shadow: 0 10px 40px rgb(20 26 60 / 45%);
  &::backdrop {
    background: rgb(20 26 60 / 45%);
  }
  & h2 {
    margin: 0 0 10px;
    font-size: 16px;
  }
`;

const popIn = keyframes`
  from {
    opacity: 0;
    transform: scale(0.94);
  }
`;

const fadeIn = keyframes`
  from {
    opacity: 0;
  }
`;

const popDialogStyle = css`
  border-radius: 18px;
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 18px 48px rgb(20 26 60 / 38%);
  &[open] {
    animation: ${popIn} 0.2s ease-out;
  }
  &::backdrop {
    background: rgb(20 26 60 / 32%);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    animation: ${fadeIn} 0.2s ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    &[open],
    &::backdrop {
      animation: none;
    }
  }
`;

const wideDialogStyle = css`
  width: min(440px, calc(100vw - 32px));
  padding: 14px;
  overflow: hidden;
  &[open] {
    display: flex;
    flex-direction: column;
  }
`;

export const dialogHeadStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  & h2 {
    margin: 0;
  }
`;

export const stackStyle = css`
  display: flex;
  flex-direction: column;
  gap: 8px;
  & button {
    height: 46px;
    font-size: 15px;
  }
`;
