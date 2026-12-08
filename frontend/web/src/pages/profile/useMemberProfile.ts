import { useCallback, useEffect, useRef, useState } from 'react';
import { RequestError, type ApiRequest } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import {
  getMemberProfile,
  ProfileUnavailableError,
  setFollowing,
  type MemberProfile,
} from './profileApi';
import { PROFILE_PAGE_COPY } from './copy';
import {
  getMemberProfileCache,
  setMemberProfileCache,
} from './memberProfileCache';

type FollowAction =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'error'; readonly message: string };

interface MemberProfileState {
  readonly request: ApiRequest<MemberProfile>;
  readonly follow: FollowAction;
  readonly execute: () => Promise<void>;
  readonly toggleFollowing: () => Promise<void>;
}

const useMemberProfile = (userId: string): MemberProfileState => {
  const [request, setRequest] = useState<ApiRequest<MemberProfile>>(
    (): ApiRequest<MemberProfile> => {
      const cached = getMemberProfileCache();

      return cached?.userId === userId
        ? { status: 'success', data: cached.data }
        : { status: 'idle' };
    },
  );
  const [follow, setFollow] = useState<FollowAction>({ status: 'idle' });
  const abortControllerRef = useRef<AbortController | null>(null);

  const execute = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const { signal } = controller;

    setRequest((previous): ApiRequest<MemberProfile> =>
      previous.status === 'success' ? previous : { status: 'loading' },
    );
    try {
      const data = await getMemberProfile(userId, signal);
      if (signal.aborted) return;
      setMemberProfileCache({ userId, data });
      setRequest({ status: 'success', data });
    } catch (error: unknown) {
      if (signal.aborted) return;
      const accessLost =
        error instanceof ProfileUnavailableError ||
        (error instanceof RequestError &&
          (error.problem.status === 401 || error.problem.status === 403));
      if (accessLost) setMemberProfileCache(null);
      // 이미 보여 준 프로필이 있으면 다시 조회 실패는 무시하고 화면을 유지한다.
      setRequest((previous): ApiRequest<MemberProfile> =>
        previous.status === 'success' && !accessLost
          ? previous
          : {
              status: 'error',
              error:
                error instanceof Error
                  ? error
                  : new Error(ERROR_MESSAGES.MEMBER_PROFILE_FETCH_FAILED),
            },
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [userId]);

  useEffect((): (() => void) => {
    if (getMemberProfileCache()?.userId !== userId) {
      setMemberProfileCache(null);
      void execute();
    }

    return (): void => abortControllerRef.current?.abort();
  }, [execute, userId]);

  const toggleFollowing = async (): Promise<void> => {
    if (follow.status === 'pending' || request.status !== 'success') return;
    const previouslyFollowing = request.data.isFollowing;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setFollow({ status: 'pending' });
    try {
      await setFollowing(userId, !previouslyFollowing, controller.signal);
      if (controller.signal.aborted) return;
      await execute();
      setFollow({ status: 'idle' });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (error instanceof ProfileUnavailableError) {
        setMemberProfileCache(null);
        setRequest({ status: 'error', error });
        setFollow({ status: 'idle' });
      } else {
        setFollow({
          status: 'error',
          message:
            error instanceof RequestError &&
            error.problem.code === 'PUBLIC_PROFILE_NOT_ASSIGNED'
              ? PROFILE_PAGE_COPY.unassignedFollow
              : PROFILE_PAGE_COPY.followError,
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  return {
    request,
    follow,
    execute,
    toggleFollowing,
  };
};

export default useMemberProfile;
