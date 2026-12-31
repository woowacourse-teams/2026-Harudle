import { css } from '@emotion/react';
import type { ReactNode } from 'react';
import { PaperDialog, plainButton, primaryButton, stackStyle } from './paper';

interface NoticeAction {
  readonly label: string;
  readonly onClick: () => void;
}

interface NoticeDialogProps {
  readonly open: boolean;
  readonly id: string;
  readonly heading: string;
  readonly children: ReactNode;
  readonly primary: NoticeAction;
  readonly secondary?: NoticeAction;
  readonly onClose: () => void;
}

const NoticeDialog = ({
  open,
  id,
  heading,
  children,
  primary,
  secondary,
  onClose,
}: NoticeDialogProps) => (
  <PaperDialog open={open} labelledBy={id} onClose={onClose}>
    <div css={centerStyle}>
      <h2 id={id}>{heading}</h2>
      {children}
      <div css={stackStyle}>
        <button type="button" css={primaryButton} onClick={primary.onClick}>
          {primary.label}
        </button>
        {secondary && (
          <button type="button" css={plainButton} onClick={secondary.onClick}>
            {secondary.label}
          </button>
        )}
      </div>
    </div>
  </PaperDialog>
);

export default NoticeDialog;

const centerStyle = css`
  text-align: center;
  & p {
    margin: 0 0 12px;
    line-height: 1.5;
  }
`;
