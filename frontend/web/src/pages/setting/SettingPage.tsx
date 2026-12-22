import { Link, Navigate } from 'react-router';
import { css } from '@emotion/react';
import PageHeader from '../../shared/PageHeader';
import backIcon from '../../assets/icons/back.svg';
import { theme } from '../../styles/theme';
import useLogout from './useLogout';
import blockedIcon from '../../assets/icons/settings-blocked.svg';
import feedbackIcon from '../../assets/icons/settings-feedback.svg';
import termsIcon from '../../assets/icons/settings-terms.svg';
import privacyIcon from '../../assets/icons/settings-privacy.svg';
import versionIcon from '../../assets/icons/settings-version.svg';
import logoutIcon from '../../assets/icons/settings-logout.svg';
import accountIcon from '../../assets/icons/settings-account.svg';
import chevronIcon from '../../assets/icons/settings-chevron.svg';
import externalIcon from '../../assets/icons/settings-external.svg';
import NotificationToggle from './NotificationToggle';
import type { NativePushControls } from '../../domain/push/NativePushRegistration';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from '../../shared/constants';

interface Props {
  readonly push?: NativePushControls | null;
}

const GOOGLE_FROM_URL = 'https://forms.gle/8DMM4L835Esxk7BE6';

const SettingPage = ({ push }: Props) => {
  if (localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) === null) {
    return <Navigate to="/" replace />;
  }

  return (
    <main css={contentStyle}>
      <PageHeader
        left={
          <Link
            to="/mypage"
            aria-label="마이페이지로 돌아가기"
            css={backButtonStyle}
          >
            <img src={backIcon} alt="" />
          </Link>
        }
        title="설정"
        right={null}
      />
      <div css={scrollAreaStyle}>
        <SettingPageContent push={push} />
      </div>
    </main>
  );
};

export default SettingPage;

const SettingPageContent = ({ push }: Props) => {
  const { request, handleLogout } = useLogout();

  return (
    <div css={settingPageContentStyle}>
      <section css={menuGroupStyle}>
        <h2 css={menuGroupTitleStyle}>내 활동</h2>
        <Link css={menuRowStyle} to="/setting/blocked-users">
          <img css={rowIconStyle} src={blockedIcon} alt="" aria-hidden="true" />
          <span>차단한 사용자</span>
          <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
        </Link>
        <NotificationToggle push={push} />
      </section>

      <section css={menuGroupStyle}>
        <h2 css={menuGroupTitleStyle}>도움말 및 정책</h2>
        <a
          css={menuRowStyle}
          href={GOOGLE_FROM_URL}
          target="_blank"
          rel="noreferrer"
        >
          <img
            css={rowIconStyle}
            src={feedbackIcon}
            alt=""
            aria-hidden="true"
          />
          <span>피드백 남기기</span>
          <img css={caretStyle} src={externalIcon} alt="" aria-hidden="true" />
        </a>
        <Link css={menuRowStyle} to="/legal/terms">
          <img css={rowIconStyle} src={termsIcon} alt="" aria-hidden="true" />
          <span>이용약관</span>
          <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
        </Link>
        <Link css={menuRowStyle} to="/legal/privacy">
          <img css={rowIconStyle} src={privacyIcon} alt="" aria-hidden="true" />
          <span>개인정보처리방침</span>
          <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
        </Link>
        <div css={[menuRowStyle, versionRowStyle]}>
          <img css={rowIconStyle} src={versionIcon} alt="" aria-hidden="true" />
          <span>버전</span>
          <span css={versionValueStyle}>{__APP_VERSION__}</span>
        </div>
      </section>

      <section css={menuGroupStyle}>
        <h2 css={menuGroupTitleStyle}>계정 관리</h2>
        <button
          type="button"
          css={menuRowStyle}
          disabled={request.status === 'loading'}
          onClick={() => void handleLogout()}
        >
          <img css={rowIconStyle} src={logoutIcon} alt="" aria-hidden="true" />
          <span>로그아웃</span>
        </button>
        <Link css={menuRowStyle} to="/setting/account">
          <img css={rowIconStyle} src={accountIcon} alt="" aria-hidden="true" />
          <span>계정 정보</span>
          <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
        </Link>
        {request.status === 'error' && (
          <div css={logoutErrorStyle}>{request.error.message}</div>
        )}
      </section>
    </div>
  );
};

const contentStyle = css`
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  min-height: 0px;
  padding: 4px 20px 0 20px;

  & > header {
    flex-shrink: 0;
  }
`;

const backButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;

  img {
    width: 24px;
    height: 24px;
  }
`;

const scrollAreaStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
`;

const settingPageContentStyle = css`
  display: flex;
  flex-direction: column;
`;

const versionRowStyle = css`
  cursor: default;

  &:active {
    background-color: transparent;
  }
`;

const versionValueStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-weight: 500;
`;

const menuGroupStyle = css`
  display: flex;
  flex-direction: column;
  padding: 15px 0 9px;
  border-top: 1px solid ${theme.colors.stroke.divider};

  &:first-of-type {
    border-top: 0;
  }
`;

const menuGroupTitleStyle = css`
  margin-bottom: 5px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 18px;
`;

const menuRowStyle = css`
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  align-items: center;
  gap: 13px;
  width: 100%;
  min-height: 49px;
  padding: 6px 0;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.neutral};
  font-size: 15.5px;
  font-weight: 560;
  letter-spacing: -0.018em;
  line-height: 1.4;
  text-align: left;
  text-decoration: none;
  cursor: pointer;

  &:active {
    background-color: ${theme.colors.background.neutralSubtle};
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  @media (max-width: 350px) {
    gap: 10px;
  }
`;

const rowIconStyle = css`
  display: block;
  width: 23px;
  height: 23px;
`;

const caretStyle = css`
  display: block;
  width: 16px;
  height: 16px;
`;

const logoutErrorStyle = css`
  color: ${theme.colors.foreground.critical};
  font-size: 13px;
  line-height: 20px;
`;
