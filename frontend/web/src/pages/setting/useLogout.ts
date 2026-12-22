import { useState } from 'react';
import { type ApiRequest } from '../../shared/api';
import { requestCsrfToken, setAccessToken } from '../../shared/auth';
import { logout } from '../../domain/user/logout';
import { useAnalytics } from '../../posthog/useAnalytics';
import { clearNativePushRegistration } from '../../domain/push/pushRegistration';
import { removeGenerationId } from '../../domain/diary/diaryGenerationStore';
import {
  DIARY_GENERATION_TOAST_ID_LOCAL_STORAGE_KEY,
  HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY,
} from '../../shared/constants';
import { setViewerCache } from '../../domain/user/viewerCache';

const useLogout = () => {
  const { resetUser } = useAnalytics();
  const [request, setRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });

  const handleLogout = async () => {
    setRequest({
      status: 'loading',
    });

    try {
      const csrfToken = await requestCsrfToken();
      await logout({ csrfToken });
      clearNativePushRegistration();

      resetUser();
      setViewerCache(null);

      setRequest({
        status: 'success',
        data: undefined,
      });

      setAccessToken(null);
      localStorage.removeItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY);
      // 다음 로그인 회원이 이전 회원의 생성 작업을 조회하지 않게 한다.
      localStorage.removeItem(DIARY_GENERATION_TOAST_ID_LOCAL_STORAGE_KEY);
      removeGenerationId();
      window.location.replace('/');
    } catch (error: unknown) {
      if (error instanceof Error) {
        setRequest({
          status: 'error',
          error: error,
        });
      }
    }
  };

  return { request, handleLogout };
};

export default useLogout;
