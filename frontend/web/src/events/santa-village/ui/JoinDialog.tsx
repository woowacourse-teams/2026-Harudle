import { css } from '@emotion/react';
import type { LoginProvider } from '../../../pages/login/loginHistory';
import {
  googleSansFontFace,
  LOGIN_PROVIDERS,
  loginButtonStyle,
  providerIconStyle,
} from '../auth/loginProviders';
import { SANTA_VILLAGE_COPY } from '../copy';
import { iconCanvas } from '../scene/engine/village';
import {
  PAPER,
  PaperCanvas,
  PaperDialog,
  plainButton,
  primaryButton,
  stackStyle,
} from './paper';

const COPY = SANTA_VILLAGE_COPY.join;

type JoinDialogProps = {
  readonly open: boolean;
  readonly onBack: () => void;
} & (
  | {
      // 로그인하지 않은 친구다. 로그인 방법을 누르는 것이 동의 단추다.
      readonly purpose: 'signup';
      readonly onLogin: (provider: LoginProvider) => void;
    }
  | {
      // terms는 약관 동의만 남은 친구, village는 마을을 만들려는 주인이다.
      readonly purpose: 'terms' | 'village';
      readonly onAgree: () => void;
    }
);

// 전문은 새 탭에서 열어, 아직 저장하지 않은 글이 사라지지 않게 한다.
const LegalLink = ({ to, label }: { to: string; label: string }) => (
  <a href={to} target="_blank" rel="noreferrer">
    {label}
  </a>
);

const drawLetter = (): HTMLCanvasElement => iconCanvas('letter', 120);

// 동의는 이 창의 단추를 누를 때만 받는다.
const JoinDialog = (props: JoinDialogProps) => {
  const { open, purpose, onBack } = props;
  return (
    <PaperDialog open={open} labelledBy="santa-join" onClose={onBack} pop>
      <div css={centerStyle}>
        <div css={artStyle} aria-hidden="true">
          <PaperCanvas draw={drawLetter} />
        </div>
        <h2 id="santa-join">{COPY[purpose].heading}</h2>
        <p>{COPY[purpose].description}</p>
        <p css={consentStyle}>
          {COPY.consent.before}
          <LegalLink to="/legal/terms" label={COPY.consent.terms} />
          {COPY.consent.and}
          <LegalLink to="/legal/privacy" label={COPY.consent.privacy} />
          {COPY.consent.after}
        </p>
        {props.purpose === 'signup' ? (
          <div css={providersStyle}>
            {LOGIN_PROVIDERS.map(({ id, icon, label }) => (
              <button
                key={id}
                type="button"
                css={loginButtonStyle(id, false)}
                onClick={(): void => props.onLogin(id)}
              >
                <img src={icon} alt="" css={providerIconStyle(id)} />
                {label}
              </button>
            ))}
            <button type="button" css={plainButton} onClick={onBack}>
              {COPY[purpose].back}
            </button>
          </div>
        ) : (
          <div css={stackStyle}>
            <button type="button" css={primaryButton} onClick={props.onAgree}>
              {COPY.login}
            </button>
            <button type="button" css={plainButton} onClick={onBack}>
              {COPY[purpose].back}
            </button>
          </div>
        )}
      </div>
    </PaperDialog>
  );
};

export default JoinDialog;

const centerStyle = css`
  text-align: center;
  word-break: keep-all;
  & h2 {
    margin-bottom: 8px;
    font-size: 18px;
    font-weight: 800;
    line-height: 1.35;
    text-wrap: balance;
  }
  & p {
    /* 좌우 여백은 건드리지 않아야 폭을 좁힌 약관 안내가 가운데에 온다. */
    margin-block: 0 12px;
    line-height: 1.5;
    /* 문장마다 줄을 나누고, 한 줄에 한두 낱말만 남지 않게 줄 길이를 맞춘다. */
    white-space: pre-line;
    text-wrap: balance;
  }
`;

const artStyle = css`
  display: flex;
  justify-content: center;
  margin: -4px 0 6px;
`;

const providersStyle = css`
  ${googleSansFontFace};
  display: flex;
  flex-direction: column;
  gap: 10px;
  & > button:last-of-type {
    align-self: center;
    margin-top: 2px;
  }
`;

const consentStyle = css`
  max-width: 250px;
  margin-inline: auto;
  font-size: 12.5px;
  color: ${PAPER.muted};
  & a {
    color: inherit;
    font-weight: 700;
    text-underline-offset: 3px;
  }
`;
