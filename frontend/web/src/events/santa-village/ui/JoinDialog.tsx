import { css } from '@emotion/react';
import { SANTA_VILLAGE_COPY } from '../copy';
import {
  PAPER,
  PaperDialog,
  plainButton,
  primaryButton,
  stackStyle,
} from './paper';

const COPY = SANTA_VILLAGE_COPY.join;

interface JoinDialogProps {
  readonly open: boolean;
  // 로그인했지만 약관 동의가 남은 친구는 가입 대신 동의만 한다.
  readonly loggedIn: boolean;
  readonly onAgree: () => void;
  readonly onBack: () => void;
}

// 전문은 새 탭에서 열어, 아직 저장하지 않은 글이 사라지지 않게 한다.
const LegalLink = ({ to, label }: { to: string; label: string }) => (
  <a href={to} target="_blank" rel="noreferrer">
    {label}
  </a>
);

const JoinDialog = ({ open, loggedIn, onAgree, onBack }: JoinDialogProps) => (
  <PaperDialog open={open} labelledBy="santa-join" onClose={onBack}>
    <div css={centerStyle}>
      <h2 id="santa-join">{loggedIn ? COPY.termsHeading : COPY.heading}</h2>
      <p>{loggedIn ? COPY.termsDescription : COPY.description}</p>
      <p css={consentStyle}>
        {COPY.consent.before}
        <LegalLink to="/legal/terms" label={COPY.consent.terms} />
        {COPY.consent.and}
        <LegalLink to="/legal/privacy" label={COPY.consent.privacy} />
        {COPY.consent.after}
      </p>
      <div css={stackStyle}>
        <button type="button" css={primaryButton} onClick={onAgree}>
          {COPY.login}
        </button>
        <button type="button" css={plainButton} onClick={onBack}>
          {COPY.back}
        </button>
      </div>
    </div>
  </PaperDialog>
);

export default JoinDialog;

const centerStyle = css`
  text-align: center;
  & p {
    margin: 0 0 12px;
    line-height: 1.5;
  }
`;

const consentStyle = css`
  font-size: 12.5px;
  color: ${PAPER.muted};
  & a {
    color: inherit;
    font-weight: 700;
    text-underline-offset: 3px;
  }
`;
