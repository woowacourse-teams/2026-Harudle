import { useCallback, useEffect, useRef, useState } from 'react';
import { RequestError, type ApiRequest } from '../../shared/api';
import {
  getMemberProfile,
  ProfileUnavailableError,
  setFollowing,
  type MemberProfile,
} from './profileApi';
import { PROFILE_PAGE_COPY } from './copy';

interface MemberProfileState {
  readonly request: ApiRequest<MemberProfile>;
  readonly followPending: boolean;
  readonly followError: string | null;
  readonly reload: () => Promise<void>;
  readonly toggleFollowing: () => Promise<void>;
}

const useMemberProfile = (userId: string): MemberProfileState => {
  const [request, setRequest] = useState<ApiRequest<MemberProfile>>({
    status: 'loading',
  });
  const [followPending, setFollowPending] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const reader = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);

  const reload = useCallback(async (): Promise<void> => {
    reader.current?.abort();
    const controller = new AbortController();
    reader.current = controller;
    setRequest({ status: 'loading' });
    setFollowError(null);
    try {
      const data = await getMemberProfile(userId, controller.signal);
      if (!controller.signal.aborted) setRequest({ status: 'success', data });
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        setRequest({
          status: 'error',
          error:
            error instanceof Error
              ? error
              : new Error(PROFILE_PAGE_COPY.profileError),
        });
      }
    } finally {
      if (reader.current === controller) reader.current = null;
    }
  }, [userId]);

  useEffect((): (() => void) => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    return (): void => {
      mounted.current = false;
      reader.current?.abort();
    };
  }, [reload]);

  const toggleFollowing = async (): Promise<void> => {
    if (pending.current || request.status !== 'success') return;
    pending.current = true;
    setFollowPending(true);
    setFollowError(null);
    try {
      await setFollowing(userId, !request.data.isFollowing);
      if (mounted.current) await reload();
    } catch (error: unknown) {
      if (!mounted.current) return;
      if (error instanceof ProfileUnavailableError) {
        setRequest({ status: 'error', error });
      } else {
        setFollowError(
          error instanceof RequestError &&
            error.problem.code === 'PUBLIC_PROFILE_NOT_ASSIGNED'
            ? PROFILE_PAGE_COPY.unassignedFollow
            : PROFILE_PAGE_COPY.followError,
        );
      }
    } finally {
      pending.current = false;
      if (mounted.current) setFollowPending(false);
    }
  };

  return { request, followPending, followError, reload, toggleFollowing };
};

export default useMemberProfile;
