import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import {
  API_BASE_URL,
  isProblemDetails,
  RequestError,
} from '../../../shared/api';
import { requestCsrfToken } from '../../../shared/auth';
import { isNativeApp } from '../../../shared/bridge';
import { isMswEnabled } from '../../../shared/environment';
import { ERROR_MESSAGES } from '../../../shared/errorMessage';
import { isRecord } from '../../../shared/utils';
import {
  setLoginAttemptProvider,
  type LoginProvider,
} from '../../../pages/login/loginHistory';

// 산타마을 가입 창의 로그인 시작. 이벤트를 지울 때 로그인 화면을 되돌리지 않도록 LoginPage의 코드를 복사해 둔다.
// 앱의 Apple 로그인 결과를 받는 동안 화면에 붙어 있어야 하므로 훅으로 둔다.
export const useLoginStart = (): ((provider: LoginProvider) => void) => {
  const navigate = useNavigate();

  useEffect(() => {
    let isActive = true;
    let isSubmitting = false;

    const handleNativeMessage = async (event: Event): Promise<void> => {
      if (!(event instanceof CustomEvent)) return;

      const message: unknown = event.detail;
      if (!isRecord(message)) return;

      switch (message.type) {
        case 'auth.apple.signInResult': {
          const payload = message.payload;
          if (
            !isRecord(payload) ||
            typeof payload.authorizationCode !== 'string' ||
            !payload.authorizationCode.trim() ||
            typeof payload.identityToken !== 'string' ||
            !payload.identityToken.trim() ||
            isSubmitting
          ) {
            return;
          }

          const { authorizationCode, identityToken } = payload;
          isSubmitting = true;
          try {
            const csrfToken = await requestCsrfToken();
            if (!isActive) return;

            const response = await fetch(
              `${API_BASE_URL}/auth/apple/native/login`,
              {
                method: 'POST',
                credentials: 'include',
                headers: {
                  'Content-Type': 'application/json',
                  'X-XSRF-TOKEN': csrfToken,
                },
                body: JSON.stringify({ authorizationCode, identityToken }),
              },
            );
            if (!isActive) return;

            if (response.status !== 204) {
              const errorData: unknown = await response
                .json()
                .catch(() => null);
              if (isProblemDetails(errorData))
                throw new RequestError(errorData);
              throw new Error(ERROR_MESSAGES.LOGIN_FAILED);
            }

            setLoginAttemptProvider('apple');
            navigate('/auth/callback', { replace: true });
          } catch (error: unknown) {
            if (!isActive) return;
            alert(
              error instanceof Error
                ? error.message
                : ERROR_MESSAGES.LOGIN_FAILED,
            );
          } finally {
            isSubmitting = false;
          }
          return;
        }

        default:
          return;
      }
    };

    window.addEventListener('harudle:message', handleNativeMessage);

    return (): void => {
      isActive = false;
      window.removeEventListener('harudle:message', handleNativeMessage);
    };
  }, [navigate]);

  const handleKakaoLogin = (): void => {
    setLoginAttemptProvider('kakao');
    if (isMswEnabled) {
      navigate('/auth/callback');
      return;
    }

    window.location.assign('/oauth2/authorization/kakao');
  };

  const handleGoogleLogin = (): void => {
    setLoginAttemptProvider('google');
    if (isMswEnabled) {
      navigate('/auth/callback');
      return;
    }

    window.location.assign('/oauth2/authorization/google');
  };

  const handleAppleLogin = async (
    isApp: boolean,
  ): Promise<string | undefined> => {
    if (isApp) {
      try {
        const csrfToken = await requestCsrfToken();
        const response = await fetch(
          `${API_BASE_URL}/auth/apple/native/nonce`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'X-XSRF-TOKEN': csrfToken },
          },
        );

        if (!response.ok) {
          const errorData: unknown = await response.json().catch(() => null);
          if (isProblemDetails(errorData)) throw new RequestError(errorData);
          throw new Error(ERROR_MESSAGES.LOGIN_FAILED);
        }

        const data: unknown = await response.json();
        if (
          !isRecord(data) ||
          typeof data.nonce !== 'string' ||
          !data.nonce.trim()
        ) {
          throw new Error(ERROR_MESSAGES.LOGIN_FAILED);
        }

        // 다음 단계에서 nonce를 RN에 전달한다.
        window.ReactNativeWebView?.postMessage(
          JSON.stringify({
            type: 'auth.apple.signIn',
            payload: {
              nonce: data.nonce,
            },
          }),
        );

        return data.nonce;
      } catch (error: unknown) {
        alert(
          error instanceof Error ? error.message : ERROR_MESSAGES.LOGIN_FAILED,
        );
        return;
      }
    }

    setLoginAttemptProvider('apple');
    if (isMswEnabled) {
      navigate('/auth/callback');
      return;
    }

    window.location.assign('/oauth2/authorization/apple');
  };

  return (provider: LoginProvider): void => {
    if (provider === 'kakao') handleKakaoLogin();
    else if (provider === 'google') handleGoogleLogin();
    else void handleAppleLogin(isNativeApp());
  };
};
