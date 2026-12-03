import { useCallback, useEffect, useRef, useState } from 'react';
import { RequestError, type ApiRequest } from '../../shared/api';
import {
  getMemberProfile,
  ProfileUnavailableError,
  setFollowing,
  type MemberProfile,
} from './profileApi';
import { PROFILE_PAGE_COPY } from './copy';

type FollowAction =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'refreshError' };

type ProfileLoad =
  | { readonly kind: 'initial' }
  | { readonly kind: 'follow'; readonly previouslyFollowing: boolean };

interface MemberProfileState {
  readonly request: ApiRequest<MemberProfile>;
  readonly follow: FollowAction;
  readonly followersRevision: number;
  readonly reload: () => Promise<void>;
  readonly retryFollowRefresh: () => Promise<void>;
  readonly toggleFollowing: () => Promise<void>;
}

const useMemberProfile = (userId: string): MemberProfileState => {
  const [request, setRequest] = useState<ApiRequest<MemberProfile>>({
    status: 'loading',
  });
  const [follow, setFollow] = useState<FollowAction>({ status: 'idle' });
  const [followersRevision, setFollowersRevision] = useState(0);
  const reader = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);

  const load = useCallback(
    async (mode: ProfileLoad): Promise<void> => {
      reader.current?.abort();
      const controller = new AbortController();
      reader.current = controller;
      if (mode.kind === 'initial') setRequest({ status: 'loading' });
      try {
        const data = await getMemberProfile(userId, controller.signal);
        if (controller.signal.aborted) return;
        setRequest({ status: 'success', data });
        setFollow({ status: 'idle' });
        if (
          mode.kind === 'follow' &&
          mode.previouslyFollowing !== data.isFollowing
        ) {
          setFollowersRevision((previous): number => previous + 1);
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        const accessLost =
          error instanceof ProfileUnavailableError ||
          (error instanceof RequestError &&
            (error.problem.status === 401 || error.problem.status === 403));
        if (mode.kind === 'follow' && !accessLost) {
          setFollow({ status: 'refreshError' });
          return;
        }
        setRequest({
          status: 'error',
          error:
            error instanceof Error
              ? error
              : new Error(PROFILE_PAGE_COPY.profileError),
        });
        setFollow({ status: 'idle' });
      } finally {
        if (reader.current === controller) reader.current = null;
      }
    },
    [userId],
  );

  const reload = useCallback(
    (): Promise<void> => load({ kind: 'initial' }),
    [load],
  );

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
    if (
      pending.current ||
      follow.status === 'refreshError' ||
      request.status !== 'success'
    )
      return;
    const previouslyFollowing = request.data.isFollowing;
    pending.current = true;
    setFollow({ status: 'pending' });
    try {
      await setFollowing(userId, !previouslyFollowing);
      if (mounted.current) await load({ kind: 'follow', previouslyFollowing });
    } catch (error: unknown) {
      if (!mounted.current) return;
      if (error instanceof ProfileUnavailableError) {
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
      pending.current = false;
    }
  };

  const retryFollowRefresh = async (): Promise<void> => {
    if (
      pending.current ||
      follow.status !== 'refreshError' ||
      request.status !== 'success'
    )
      return;
    pending.current = true;
    setFollow({ status: 'pending' });
    try {
      await load({
        kind: 'follow',
        previouslyFollowing: request.data.isFollowing,
      });
    } finally {
      pending.current = false;
    }
  };

  return {
    request,
    follow,
    followersRevision,
    reload,
    retryFollowRefresh,
    toggleFollowing,
  };
};

export default useMemberProfile;
