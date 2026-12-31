import { css } from '@emotion/react';
import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet } from 'react-router';
import {
  getAgreementStatus,
  type AgreementStatus,
} from './domain/legal/agreements';
import NativeFeedNotification from './domain/push/NativeFeedNotification';
import { RequestError, type ApiRequest } from './shared/api';
import ActionButton from './shared/ActionButton';
import GuestTrialNotice from './pages/feed/guest-trial/GuestTrialNotice';
import LoadingSpinner from './shared/LoadingSpinner';
import PatchNoteModal from './shared/PatchNoteModal';
import { theme } from './styles/theme';
import { CONSENT_COPY } from './pages/consent/copy';
import { LOGIN_COPY } from './pages/login/copy';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from './shared/constants';
import NativeFollowNotification from './domain/push/NativeFollowNotification';

// 레이아웃 라우트로 유지되므로 회원 화면 사이를 이동할 때는 동의 상태를 다시 조회하지 않는다.
const AgreementRoute = () => {
  const [request, setRequest] = useState<ApiRequest<AgreementStatus | null>>({
    status: 'loading',
  });
  const [attempt, setAttempt] = useState(0);

  useEffect((): (() => void) => {
    const controller = new AbortController();
    const execute = async (): Promise<void> => {
      setRequest({ status: 'loading' });
      let hasLoginHistory = false;
      try {
        hasLoginHistory =
          localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) !== null;
      } catch {
        /* 저장소 표시는 조회 여부의 힌트로만 사용하며 실제 회원 권한은 서버가 검사한다. */
      }
      if (!hasLoginHistory) {
        setRequest({ status: 'success', data: null });
        return;
      }
      try {
        const status = await getAgreementStatus({ signal: controller.signal });
        if (!controller.signal.aborted) {
          setRequest({ status: 'success', data: status });
        }
      } catch (error: unknown) {
        if (!controller.signal.aborted)
          setRequest({
            status: 'error',
            error:
              error instanceof Error
                ? error
                : new Error(CONSENT_COPY.loadError),
          });
      }
    };
    void execute();
    return (): void => {
      controller.abort();
    };
  }, [attempt]);

  if (request.status === 'idle' || request.status === 'loading')
    return <LoadingSpinner />;
  if (request.status === 'error') {
    const suspended =
      request.error instanceof RequestError &&
      request.error.problem.code === 'ACCOUNT_SUSPENDED';
    return (
      <main css={feedbackStyle}>
        <div role="alert" css={errorStyle}>
          <p>
            {suspended ? LOGIN_COPY.suspendedAccount : CONSENT_COPY.loadError}
          </p>
          {!suspended && (
            <ActionButton
              label={CONSENT_COPY.retry}
              variant="secondary"
              onClick={(): void => setAttempt((current): number => current + 1)}
            />
          )}
          <Link to="/consent">
            {suspended ? CONSENT_COPY.accountActions : CONSENT_COPY.title}
          </Link>
        </div>
      </main>
    );
  }
  if (request.data?.requiresAcceptance)
    return <Navigate to="/consent" replace />;
  return (
    <>
      <NativeFeedNotification />
      <NativeFollowNotification />
      <GuestTrialNotice />
      {request.data && <PatchNoteModal />}
      <Outlet />
    </>
  );
};

export default AgreementRoute;

const feedbackStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 24px 20px;
`;
const errorStyle = css`
  display: grid;
  gap: 16px;
  width: min(100%, 280px);
  text-align: center;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 14px;
  line-height: 22px;
  a {
    color: ${theme.colors.foreground.brand};
    text-underline-offset: 3px;
  }
`;
