import { useRef, useState } from 'react';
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
import callMadeIcon from '../../assets/icons/call_made.svg';
import logoutIcon from '../../assets/icons/logout.svg';
import articlePersonIcon from '../../assets/icons/article_person.svg';
import LoadingSpinner from '../../shared/LoadingSpinner';
import blockIcon from '../../assets/icons/block.svg';
import chevronRightIcon from '../../assets/icons/chevron-right.svg';
import NotificationToggle from './NotificationToggle';
import WithdrawalModal from './WithdrawalModal';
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
        <SettingPageContent push={push} />
        <p css={versionStyle}>버전 {__APP_VERSION__}</p>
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
  const [showWithdrawal, setShowWithdrawal] = useState(false);
  const withdrawalControl = (
    <>
      <button
        type="button"
        css={logoutButtonStyle}
        onClick={(): void => setShowWithdrawal(true)}
      >
        회원 탈퇴
      </button>
      {showWithdrawal && (
        <WithdrawalModal onClose={(): void => setShowWithdrawal(false)} />
      )}
    </>
  );

  if (profileRequest.status === 'idle' || profileRequest.status === 'loading') {
    return <LoadingSpinner />;
  }

  if (profileRequest.status === 'error') {
    return (
      <>
        <SettingError errorMessage={profileRequest.error.message} />
        {withdrawalControl}
      </>
    );
  }

  const {
    name,
    oauthProviders,
    nickname: currentNickname,
    profileImageUrl,
  } = profileRequest.data;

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
        <div css={nicknameStyle}>
          <span css={nicknameLabelStyle}>닉네임</span>
          <strong>{currentNickname}</strong>
        </div>
        <button
          type="button"
          css={editNicknameButtonStyle}
          onClick={() => profileModalRef.current?.open()}
        >
          프로필 수정
        </button>
      </div>
      <div css={settingCardStyle}>
        <Link
          css={[settingRowStyle, settingLinkStyle]}
          to="/setting/characters"
        >
          <span css={settingLabelStyle}>내 캐릭터</span>
          <img
            css={iconStyle}
            src={chevronRightIcon}
            alt=""
            aria-hidden="true"
          />
        </Link>
      </div>

      <div css={settingCardStyle}>
        <div css={settingRowStyle}>
          <span css={settingLabelStyle}>소셜 계정 이름</span>
          <span css={settingValueStyle}>
            <span>{name}</span>
          </span>
        </div>
        <div css={settingRowStyle}>
          <span css={settingLabelStyle}>소셜 계정</span>
          <span css={settingValueStyle}>
            <span>{oauthProviders.join(', ')}</span>
          </span>
        </div>
      </div>

      <div css={settingCardStyle}>
        <a
          css={[settingRowStyle, settingLinkStyle]}
          href={GOOGLE_FROM_URL}
          target="blank"
        >
          <span css={settingLabelStyle}>피드백 남기기</span>
          <img css={iconStyle} src={callMadeIcon} alt="" aria-hidden="true" />
        </a>

        <Link css={[settingRowStyle, settingLinkStyle]} to="/legal/terms">
          <span css={settingLabelStyle}>이용약관</span>
          <img
            css={iconStyle}
            src={articlePersonIcon}
            alt=""
            aria-hidden="true"
          />
        </Link>

        <Link css={[settingRowStyle, settingLinkStyle]} to="/legal/privacy">
          <span css={settingLabelStyle}>개인정보처리방침</span>
          <img
            css={iconStyle}
            src={articlePersonIcon}
            alt=""
            aria-hidden="true"
          />
        </Link>
      </div>

      <div css={settingCardStyle}>
        <Link
          css={[settingRowStyle, settingLinkStyle]}
          to="/setting/blocked-users"
        >
          <span css={settingLabelStyle}>차단한 사용자</span>
          <span css={[iconStyle, blockedUsersIconStyle]} aria-hidden="true" />
        </Link>
      </div>

      <NotificationToggle push={push} />

      <button
        type="button"
        css={logoutButtonStyle}
        disabled={request.status === 'loading'}
        onClick={() => void handleLogout()}
      >
        <span>로그아웃</span>
        <img css={logoutIconStyle} src={logoutIcon} alt="" aria-hidden="true" />
      </button>
      {withdrawalControl}
      <ProfileEditModal
        ref={profileModalRef}
        profile={profileRequest.data}
        onSaved={(profile) => {
          hasRetriedImage.current = false;
          updateProfile(profile);
        }}
      />
      {request.status === 'error' && (
        <div css={logoutErrorStyle}>{request.error.message}</div>
      )}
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

const settingPageContentStyle = css`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;

  & > * {
    flex-shrink: 0;
  }
`;

const versionStyle = css`
  margin: 0;
  padding: 8px 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 20px;
  text-align: center;
`;

const settingCardStyle = css`
  overflow: hidden;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 16px;
`;

const settingLinkStyle = css`
  color: ${theme.colors.foreground.neutral};
  text-decoration: none;

  &:active {
    background-color: #f8f7fa;
  }
`;

const iconStyle = css`
  width: 24px;
  height: 24px;
`;

const settingRowStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 60px;
  padding: 0 16px;
  font-size: 15px;
  line-height: 24px;

  &:first-of-type {
    border-bottom: 1px solid ${theme.colors.stroke.divider};
  }
`;

const settingLabelStyle = css`
  color: ${theme.colors.foreground.neutral};
`;

const blockedUsersIconStyle = css`
  background-color: #1c1b1f;
  -webkit-mask: url(${blockIcon}) center / contain no-repeat;
  mask: url(${blockIcon}) center / contain no-repeat;
`;

const settingValueStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  text-transform: capitalize;
`;

const logoutButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 56px;
  padding: 0 16px;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 16px;
  background-color: transparent;
  color: ${theme.colors.foreground.critical};
  font-size: 15px;
  font-weight: 500;
  line-height: 24px;
  text-align: left;
  cursor: pointer;

  &:active {
    background-color: ${theme.colors.background.criticalWeak};
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const logoutIconStyle = css`
  width: 24px;
  height: 24px;
`;

const logoutErrorStyle = css`
  color: ${theme.colors.foreground.critical};
  font-size: 13px;
  line-height: 20px;
`;

const profileStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0 10px;
`;

const profileImageStyle = css`
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  background-color: ${theme.colors.stroke.brandWeak};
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

const nicknameStyle = css`
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
  color: ${theme.colors.foreground.neutral};
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
  overflow-wrap: anywhere;
`;

const nicknameLabelStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
`;

const editNicknameButtonStyle = css`
  padding: 8px;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.brand};
  font-size: 14px;
  cursor: pointer;
`;
