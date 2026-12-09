import { css } from '@emotion/react';
import { card, glass, PAPER, paperButton, primaryButton } from './paper';

// 아래쪽 조작: 한 판에 몰아 두지 않고 따로 띄운다. 글과 작은 단추는 마을이 비치는 유리 조각, 큰 단추는 혼자 선다.
export const dockStyle = css`
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 6;
  width: min(560px, calc(100vw - 32px));
  transform: translateX(-50%);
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
