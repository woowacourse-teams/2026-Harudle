import { css } from '@emotion/react';
import { useEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import settingIcon from '../../assets/icons/settings.svg';
import type { ProfileResponse } from '../../domain/user/profile';
import type { ApiRequest } from '../../shared/api';
import ActionButton from '../../shared/ActionButton';
import BottomNavigationLayout from '../../shared/BottomNavigationLayout';
import LoadingSpinner from '../../shared/LoadingSpinner';
import type { ModalHandle } from '../../shared/Modal';
import { isRecord } from '../../shared/utils';
import { theme } from '../../styles/theme';
import ProfileEditModal from '../setting/ProfileEditModal';
import {
  ProfileAvatar,
  ProfileFeeds,
  ProfileRelationships,
} from './ProfileLists';
import {
  getProfileViewer,
  ProfileUnavailableError,
  type ProfileViewer,
  type RelationshipList,
} from './profileApi';
import useMemberProfile from './useMemberProfile';
import { PROFILE_PAGE_COPY } from './copy';

type Tab = 'feeds' | RelationshipList;

interface ProfilePageProps {
  readonly own?: boolean;
}

const ProfilePage = ({ own = false }: ProfilePageProps) => {
  const userId = useParams<'userId'>().userId?.toLowerCase();
  const location = useLocation();
  const state: unknown = location.state;
  const hasLoginHistory =
    localStorage.getItem('harudle.has-completed-oauth') !== null;
  const navigate = useNavigate();
  const goBack = (): void => {
    if (isRecord(state) && state.fromApp === true) void navigate(-1);
    else void navigate('/');
  };

  return (
    <BottomNavigationLayout
      headerLeft={
        own ? undefined : (
          <button
            type="button"
            css={iconLinkStyle}
            aria-label={PROFILE_PAGE_COPY.back}
            onClick={goBack}
          >
            <img src={backIcon} alt="" />
          </button>
        )
      }
      headerRight={
        own && hasLoginHistory ? (
          <Link
            to="/setting"
            css={iconLinkStyle}
            aria-label={PROFILE_PAGE_COPY.settings}
          >
            <img src={settingIcon} alt="" />
          </Link>
        ) : undefined
      }
    >
      <main css={mainStyle}>
        <h1 css={titleStyle}>
          {own ? PROFILE_PAGE_COPY.mine : PROFILE_PAGE_COPY.member}
        </h1>
        {!hasLoginHistory ? (
          <div css={feedbackStyle}>
            <p>{PROFILE_PAGE_COPY.loginPrompt}</p>
            <Link css={textLinkStyle} to="/login">
              {PROFILE_PAGE_COPY.login}
            </Link>
          </div>
        ) : (
          <ProfileIdentity
            key={own ? 'own' : userId}
            userId={own ? undefined : userId}
          />
        )}
      </main>
    </BottomNavigationLayout>
  );
};

export default ProfilePage;

const ProfileIdentity = ({
  userId,
}: {
  readonly userId: string | undefined;
}) => {
  const { search } = useLocation();
  const [request, setRequest] = useState<ApiRequest<ProfileViewer>>({
    status: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  useEffect((): (() => void) => {
    const controller = new AbortController();
    void getProfileViewer(controller.signal)
      .then((data): void => {
        if (!controller.signal.aborted) setRequest({ status: 'success', data });
      })
      .catch((error: unknown): void => {
        if (controller.signal.aborted) return;
        setRequest({
          status: 'error',
          error:
            error instanceof Error
              ? error
              : new Error(PROFILE_PAGE_COPY.accountError),
        });
      });
    return (): void => controller.abort();
  }, [attempt]);

  if (request.status === 'idle' || request.status === 'loading')
    return <LoadingSpinner />;
  if (request.status === 'error') {
    return (
      <div css={feedbackStyle}>
        <p role="alert">{PROFILE_PAGE_COPY.accountError}</p>
        <ActionButton
          label={PROFILE_PAGE_COPY.retry}
          variant="secondary"
          onClick={(): void => {
            setRequest({ status: 'loading' });
            setAttempt((previous): number => previous + 1);
          }}
        />
      </div>
    );
  }
  const viewer = request.data;
  if (userId === viewer.id.toLowerCase()) {
    return <Navigate to={{ pathname: '/mypage', search }} replace />;
  }
  if (userId === undefined && !viewer.hasPublicProfile) {
    return (
      <div css={feedbackStyle}>
        <p>{PROFILE_PAGE_COPY.unassigned}</p>
        <Link css={textLinkStyle} to="/album">
          {PROFILE_PAGE_COPY.album}
        </Link>
      </div>
    );
  }
  return (
    <ProfileContent
      userId={userId ?? viewer.id}
      viewer={viewer}
      onProfileSaved={(profile): void =>
        setRequest({
          status: 'success',
          data: { ...viewer, editableProfile: profile },
        })
      }
    />
  );
};

const ProfileContent = ({
  userId,
  viewer,
  onProfileSaved,
}: {
  readonly userId: string;
  readonly viewer: ProfileViewer;
  readonly onProfileSaved: (profile: ProfileResponse) => void;
}) => {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const originState: unknown = location.state;
  const selectedTab = params.get('tab');
  const tab: Tab =
    selectedTab === 'followers' || selectedTab === 'following'
      ? selectedTab
      : 'feeds';
  const selectTab = (next: Tab): void => {
    const query = new URLSearchParams(params);
    if (next === 'feeds') query.delete('tab');
    else query.set('tab', next);
    setParams(query, { replace: true, state: originState });
  };
  const modalRef = useRef<ModalHandle>(null);
  const {
    request,
    reload,
    follow,
    followersRevision,
    retryFollowRefresh,
    toggleFollowing,
  } = useMemberProfile(userId);

  if (request.status === 'loading' || request.status === 'idle')
    return <LoadingSpinner />;
  if (request.status === 'error') {
    const unavailable = request.error instanceof ProfileUnavailableError;
    return (
      <div css={feedbackStyle}>
        <p role="alert">
          {unavailable ? request.error.message : PROFILE_PAGE_COPY.profileError}
        </p>
        {!unavailable && (
          <ActionButton
            label={PROFILE_PAGE_COPY.retry}
            variant="secondary"
            onClick={(): void => void reload()}
          />
        )}
      </div>
    );
  }

  const profile = request.data;
  const isOwn = viewer.id === userId;
  const myProfile = isOwn ? viewer.editableProfile : null;
  const { nickname, profileImageUrl } = myProfile ?? profile;
  const choices: readonly { readonly id: Tab; readonly label: string }[] = [
    { id: 'feeds', label: PROFILE_PAGE_COPY.feeds },
    {
      id: 'followers',
      label: `${PROFILE_PAGE_COPY.followers} ${profile.followerCount}`,
    },
    {
      id: 'following',
      label: `${PROFILE_PAGE_COPY.following} ${profile.followingCount}`,
    },
  ];

  return (
    <>
      <div css={profileHeaderStyle}>
        <ProfileAvatar key={profileImageUrl} src={profileImageUrl} />
        <h2 css={nicknameStyle}>{nickname}</h2>
      </div>
      {isOwn ? (
        <div css={myActionsStyle}>
          {myProfile && (
            <ActionButton
              label={PROFILE_PAGE_COPY.edit}
              variant="secondary"
              onClick={(): void => modalRef.current?.open()}
            />
          )}
          <Link css={textLinkStyle} to="/album">
            {PROFILE_PAGE_COPY.album}
          </Link>
          {myProfile && (
            <ProfileEditModal
              ref={modalRef}
              profile={myProfile}
              onSaved={onProfileSaved}
            />
          )}
        </div>
      ) : (
        <div css={followStyle}>
          <ActionButton
            label={
              follow.status === 'pending'
                ? PROFILE_PAGE_COPY.followPending
                : profile.isFollowing
                  ? PROFILE_PAGE_COPY.unfollow
                  : PROFILE_PAGE_COPY.follow
            }
            variant={profile.isFollowing ? 'secondary' : 'primary'}
            disabled={
              follow.status === 'pending' ||
              follow.status === 'refreshError' ||
              (!viewer.hasPublicProfile && !profile.isFollowing)
            }
            onClick={(): void => void toggleFollowing()}
          />
          {follow.status === 'error' && <p role="alert">{follow.message}</p>}
          {follow.status === 'refreshError' && (
            <>
              <p role="alert">{PROFILE_PAGE_COPY.followRefreshError}</p>
              <ActionButton
                label={PROFILE_PAGE_COPY.retryFollowRefresh}
                variant="secondary"
                onClick={(): void => void retryFollowRefresh()}
              />
            </>
          )}
          {!viewer.hasPublicProfile && !profile.isFollowing && (
            <p>{PROFILE_PAGE_COPY.unassignedFollow}</p>
          )}
        </div>
      )}
      <div css={tabsStyle} role="group" aria-label={PROFILE_PAGE_COPY.lists}>
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            aria-pressed={tab === choice.id}
            onClick={(): void => selectTab(choice.id)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      {tab === 'feeds' ? (
        <ProfileFeeds userId={userId} />
      ) : (
        <ProfileRelationships
          key={tab === 'followers' ? `followers-${followersRevision}` : tab}
          userId={userId}
          viewerId={viewer.id}
          list={tab}
        />
      )}
    </>
  );
};

const mainStyle = css`
  flex: 1;
  min-height: 0;
  padding: 4px 20px 20px;
  overflow-y: auto;
`;

const titleStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 22px;
  font-weight: 700;
  line-height: 32px;
`;

const iconLinkStyle = css`
  display: grid;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: none;
  place-items: center;
  cursor: pointer;
  img {
    width: 24px;
    height: 24px;
  }
`;

const profileHeaderStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
`;

const nicknameStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 20px;
  font-weight: 700;
  overflow-wrap: anywhere;
`;

const myActionsStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  > * {
    flex: 1;
  }
`;

const textLinkStyle = css`
  display: grid;
  min-height: 44px;
  place-items: center;
  color: ${theme.colors.foreground.brand};
  font-weight: 600;
  text-underline-offset: 3px;
`;

const followStyle = css`
  display: grid;
  gap: 8px;
  color: ${theme.colors.foreground.critical};
`;

const tabsStyle = css`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 16px 0 12px;
  border-bottom: 1px solid ${theme.colors.stroke.divider};
  button {
    min-height: 44px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: ${theme.colors.foreground.neutralMuted};
    font-weight: 600;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    border-color: ${theme.colors.stroke.brandStrong};
    color: ${theme.colors.foreground.brand};
  }
`;

const feedbackStyle = css`
  display: grid;
  gap: 12px;
  padding: 24px 8px;
  color: ${theme.colors.foreground.neutralMuted};
  text-align: center;
`;
