import { css } from '@emotion/react';
import { card, glass, PAPER, paperButton, primaryButton } from './paper';

// 오른쪽 단추 줄의 자리. count는 Fab이 그리는 단추 수와 같아야 한다.
export const FAB = { top: 76, size: 46, gap: 10, count: 4 } as const;
const FAB_BOTTOM = `calc(${FAB.top}px + env(safe-area-inset-top) + ${
  FAB.count * FAB.size + (FAB.count - 1) * FAB.gap
}px)`;

export const dockStyle = css`
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom) + var(--village-cover, 0px));
  z-index: 6;
  display: flex;
  flex-direction: column;
  width: min(560px, calc(100vw - 32px));
  transform: translateX(-50%);
  /* 683px 아래에서는 묶음이 오른쪽 단추 줄과 같은 세로줄에 놓인다. 단추 줄 아래까지만 자라고,
     넘치면 조각 도구 카드가 줄어 안에서 스크롤된다. */
  @media (max-width: 683px) {
    max-height: calc(
      100% - ${FAB_BOTTOM} - 10px -
        16px - env(safe-area-inset-bottom) - var(--village-cover, 0px)
    );
  }
`;

export const barStyle = css`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-weight: 700;
`;

export const barTextStyle = css`
  ${glass};
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  height: 42px;
  padding: 0 16px;
  border-radius: 21px;
`;

export const glassButtonStyle = css`
  ${paperButton};
  ${glass};
  height: 42px;
  margin-left: auto;
  padding: 0 16px;
  border-radius: 21px;
  font-size: 15px;
  &:hover {
    background: rgb(255 252 246 / 70%);
  }
`;

export const barButtonStyle = css`
  ${paperButton};
  height: 44px;
  padding: 0 16px;
  font-size: 15px;
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 2px 5px rgb(30 40 80 / 16%);
`;

export const barPrimaryStyle = css`
  ${primaryButton};
  flex: 1;
  height: 44px;
  font-size: 15px;
`;

export const hintStyle = css`
  ${glass};
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0 auto;
  padding: 8px 16px;
  border-radius: 21px;
  font-size: 12.5px;
  font-weight: 700;
  color: ${PAPER.ink};
  & canvas {
    width: auto;
    height: 28px;
    transform: rotate(-5deg);
  }
`;

export const statusStyle = css`
  ${card};
  position: absolute;
  left: 50%;
  bottom: calc(100% + 10px);
  width: max-content;
  max-width: 90%;
  margin: 0;
  padding: 6px 12px;
  font-size: 13px;
  transform: translateX(-50%);
  pointer-events: none;
  &:empty {
    display: none;
  }
`;
