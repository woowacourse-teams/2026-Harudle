import { useRef } from 'react';
import { Link } from 'react-router';
import { type ModalHandle } from '../../shared/Modal';
import ProfileEditModal from './ProfileEditModal';
import profileFallbackImage from '../../assets/images/profile-fallback.svg';
import { css } from '@emotion/react';
import BottomNavigationLayout from '../../shared/BottomNavigationLayout';
import useProfile from './useProfile';
import { theme } from '../../styles/theme';
import useLogout from './useLogout';
import SettingError from './SettingError';
import LoadingSpinner from '../../shared/LoadingSpinner';
import characterIcon from '../../assets/icons/settings-character.svg';
import blockedIcon from '../../assets/icons/settings-blocked.svg';
import feedbackIcon from '../../assets/icons/settings-feedback.svg';
import termsIcon from '../../assets/icons/settings-terms.svg';
import privacyIcon from '../../assets/icons/settings-privacy.svg';
import versionIcon from '../../assets/icons/settings-version.svg';
import logoutIcon from '../../assets/icons/settings-logout.svg';
import accountIcon from '../../assets/icons/settings-account.svg';
import chevronIcon from '../../assets/icons/settings-chevron.svg';
import externalIcon from '../../assets/icons/settings-external.svg';
import profileChevronIcon from '../../assets/icons/settings-profile-chevron.svg';
import { LOGIN_PROVIDER_LABELS } from '../login/loginHistory';
import NotificationToggle from './NotificationToggle';
import type { NativePushControls } from '../../domain/push/NativePushRegistration';

interface Props {
  readonly push?: NativePushControls | null;
}

const GOOGLE_FROM_URL = 'https://forms.gle/8DMM4L835Esxk7BE6';

const SettingPage = ({ push }: Props) => {
  return (
    <BottomNavigationLayout>
      <main css={contentStyle}>
        <div css={pageTitleStyle}>설정</div>
        <div css={scrollAreaStyle}>
          <SettingPageContent push={push} />
        </div>
      </main>
    </BottomNavigationLayout>
  );
};

export default SettingPage;

const SettingPageContent = ({ push }: Props) => {
  const { profileRequest, updateProfile, refreshProfile } = useProfile();
  const profileModalRef = useRef<ModalHandle>(null);
  const hasRetriedImage = useRef(false);
  const { request, handleLogout } = useLogout();
  const accountLink = (
    <Link css={menuRowStyle} to="/setting/account">
      <img css={rowIconStyle} src={accountIcon} alt="" aria-hidden="true" />
      <span>계정 정보</span>
      <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
    </Link>
  );

  if (profileRequest.status === 'idle' || profileRequest.status === 'loading') {
    return <LoadingSpinner />;
  }

  if (profileRequest.status === 'error') {
    return (
      <>
        <SettingError errorMessage={profileRequest.error.message} />
        {accountLink}
      </>
    );
  }

  const {
    name,
    oauthProviders,
    nickname: currentNickname,
    profileImageUrl,
  } = profileRequest.data;
  const providerLabel = oauthProviders
    .map((provider) => LOGIN_PROVIDER_LABELS[provider])
    .join(', ');

  return (
    <div css={settingPageContentStyle}>
      <div css={profileStyle}>
        <button
          type="button"
          css={profileImageButtonStyle}
          aria-label="프로필 사진 수정"
          onClick={() => profileModalRef.current?.open()}
        >
          <img
            css={profileImageStyle}
            src={profileImageUrl || profileFallbackImage}
            alt=""
            onError={(event) => {
              if (
                event.currentTarget.getAttribute('src') !== profileFallbackImage
              ) {
                event.currentTarget.src = profileFallbackImage;
                if (!hasRetriedImage.current) {
                  hasRetriedImage.current = true;
                  void refreshProfile();
                }
              }
            }}
          />
        </button>
        <div css={profileCopyStyle}>
          <strong css={nicknameStyle}>{currentNickname}</strong>
          <span css={providerStyle}>
            {providerLabel} · {name}
          </span>
        </div>
        <button
          type="button"
          css={editProfileButtonStyle}
          onClick={() => profileModalRef.current?.open()}
        >
          프로필 수정
          <img
            css={editProfileChevronStyle}
            src={profileChevronIcon}
            alt=""
            aria-hidden="true"
          />
        </button>
      </div>

      <section css={menuGroupStyle}>
        <h2 css={menuGroupTitleStyle}>내 활동</h2>
        <Link css={menuRowStyle} to="/setting/characters">
          <img
            css={rowIconStyle}
            src={characterIcon}
            alt=""
            aria-hidden="true"
          />
          <span>내 캐릭터</span>
          <img css={caretStyle} src={chevronIcon} alt="" aria-hidden="true" />
        </Link>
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
        {accountLink}
        {request.status === 'error' && (
          <div css={logoutErrorStyle}>{request.error.message}</div>
        )}
      </section>
      <ProfileEditModal
        ref={profileModalRef}
        profile={profileRequest.data}
        onSaved={(profile) => {
          hasRetriedImage.current = false;
          updateProfile(profile);
        }}
      />
    </div>
  );
};

const contentStyle = css`
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0px;
  padding: 4px 20px 0 20px;
`;

const pageTitleStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 22px;
  font-weight: 700;
  line-height: 32px;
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

const profileStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 83px;
  padding: 7px 0 11px;
`;

const profileImageButtonStyle = css`
  display: flex;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const profileImageStyle = css`
  width: 49px;
  height: 49px;
  border-radius: 50%;
  object-fit: cover;
  background-color: ${theme.colors.stroke.brandWeak};

  @media (max-width: 350px) {
    width: 44px;
    height: 44px;
  }
`;

const profileCopyStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;

const nicknameStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 17.5px;
  font-weight: 700;
  letter-spacing: -0.031em;
  line-height: 1.25;
  overflow-wrap: anywhere;
`;

const providerStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12.5px;
  line-height: 1.35;
  overflow-wrap: anywhere;
`;

const editProfileButtonStyle = css`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 3px;
  padding: 8px 0 8px 8px;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.brand};
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
`;

const editProfileChevronStyle = css`
  width: 14px;
  height: 14px;
`;

const menuGroupStyle = css`
  display: flex;
  flex-direction: column;
  padding: 15px 0 9px;
  border-top: 1px solid ${theme.colors.stroke.divider};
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
