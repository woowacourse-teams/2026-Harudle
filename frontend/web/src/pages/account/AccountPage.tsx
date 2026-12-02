import { css } from '@emotion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import withdrawIcon from '../../assets/icons/settings-withdraw.svg';
import LoadingSpinner from '../../shared/LoadingSpinner';
import PageHeader from '../../shared/PageHeader';
import { theme } from '../../styles/theme';
import { LOGIN_PROVIDER_LABELS } from '../login/loginHistory';
import SettingError from '../setting/SettingError';
import useProfile from '../setting/useProfile';
import WithdrawalModal from '../setting/WithdrawalModal';
import { ACCOUNT_COPY } from './copy';

const AccountPage = () => (
  <main css={pageStyle}>
    <PageHeader
      left={
        <Link
          to="/setting"
          aria-label={ACCOUNT_COPY.back}
          css={backButtonStyle}
        >
          <img src={backIcon} alt="" />
        </Link>
      }
      title={ACCOUNT_COPY.title}
      right={null}
    />
    <AccountContent />
  </main>
);

export default AccountPage;

const AccountContent = () => {
  const { profileRequest } = useProfile();
  const [showWithdrawal, setShowWithdrawal] = useState(false);
  const withdrawalControl = (
    <div css={withdrawAreaStyle}>
      <button
        type="button"
        css={withdrawRowStyle}
        onClick={(): void => setShowWithdrawal(true)}
      >
        <img
          css={withdrawIconStyle}
          src={withdrawIcon}
          alt=""
          aria-hidden="true"
        />
        <span>{ACCOUNT_COPY.withdraw}</span>
      </button>
      {showWithdrawal && (
        <WithdrawalModal onClose={(): void => setShowWithdrawal(false)} />
      )}
    </div>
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

  const { name, oauthProviders } = profileRequest.data;
  const providerLabel = oauthProviders
    .map((provider) => LOGIN_PROVIDER_LABELS[provider])
    .join(', ');

  return (
    <>
      <section css={sectionStyle}>
        <h2 css={sectionTitleStyle}>{ACCOUNT_COPY.loginAccount}</h2>
        <dl>
          <div css={infoRowStyle}>
            <dt>{ACCOUNT_COPY.provider}</dt>
            <dd css={infoValueStyle}>{providerLabel}</dd>
          </div>
          <div css={infoRowStyle}>
            <dt>{ACCOUNT_COPY.name}</dt>
            <dd css={infoValueStyle}>{name}</dd>
          </div>
        </dl>
      </section>
      {withdrawalControl}
    </>
  );
};

const pageStyle = css`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  padding: 4px 20px 20px;
  overflow-y: auto;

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

const sectionStyle = css`
  display: flex;
  flex-direction: column;
  padding: 8px 0 9px;
`;

const sectionTitleStyle = css`
  margin-bottom: 5px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 18px;
`;

const infoRowStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 49px;
  padding: 6px 0;
  color: ${theme.colors.foreground.neutral};
  font-size: 15.5px;
  font-weight: 560;
  letter-spacing: -0.018em;
  line-height: 1.4;
`;

const infoValueStyle = css`
  min-width: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-weight: 500;
  text-align: right;
  overflow-wrap: anywhere;
`;

const withdrawAreaStyle = css`
  flex-shrink: 0;
  margin-top: auto;
  padding-top: 9px;
  border-top: 1px solid ${theme.colors.stroke.divider};
`;

const withdrawRowStyle = css`
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: center;
  gap: 13px;
  width: 100%;
  min-height: 49px;
  padding: 6px 0;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -0.018em;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;

  &:active {
    background-color: ${theme.colors.background.neutralSubtle};
  }

  @media (max-width: 350px) {
    gap: 10px;
  }
`;

const withdrawIconStyle = css`
  display: block;
  width: 23px;
  height: 23px;
`;
