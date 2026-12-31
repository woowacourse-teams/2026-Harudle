import { css } from '@emotion/react';
import type { ReactNode } from 'react';
import { card } from './paper';

interface LetterCardProps {
  readonly heading: string;
  readonly body: string;
  readonly children?: ReactNode;
}

const LetterCard = ({ heading, body, children }: LetterCardProps) => (
  <div css={letterStyle}>
    <b>{heading}</b>
    <p>{body}</p>
    {children && <div css={comicStyle}>{children}</div>}
  </div>
);

export default LetterCard;

const letterStyle = css`
  ${card};
  position: fixed;
  top: calc(76px + env(safe-area-inset-top));
  left: 16px;
  z-index: 6;
  box-sizing: border-box;
  width: min(300px, calc(100vw - 96px));
  padding: 12px 14px;
  & b {
    display: block;
    margin-bottom: 4px;
  }
  & p {
    margin: 0;
    line-height: 1.5;
    white-space: pre-wrap;
  }
`;

const comicStyle = css`
  margin-top: 8px;
`;
