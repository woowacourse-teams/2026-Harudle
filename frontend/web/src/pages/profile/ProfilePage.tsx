import { css } from '@emotion/react';
import { useEffect, useRef, useState, type Ref } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import fourCutAlbumIcon from '../../assets/icons/four-cut-album.svg';
import checkIcon from '../../assets/icons/check.svg';
import characterIcon from '../../assets/icons/settings-character.svg';
import settingIcon from '../../assets/icons/settings.svg';
import {
  getProfileViewer,
  type ProfileResponse,
  type ProfileViewer,
} from '../../domain/user/profile';
import { getViewerCache, setViewerCache } from '../../domain/user/viewerCache';
import { useErrorTracking } from '../../posthog/useErrorTracking';
import type { ApiRequest } from '../../shared/api';
import ActionButton from '../../shared/ActionButton';
import BottomNavigationLayout from '../../shared/BottomNavigationLayout';
import { isFromApp } from '../../shared/appNavigation';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import LoadingSpinner from '../../shared/LoadingSpinner';
import type { ModalHandle } from '../../shared/Modal';
import PageHeader from '../../shared/PageHeader';
import PullToRefresh, {
  type PullToRefreshHandle,
} from '../../shared/PullToRefresh';
import VisuallyHidden from '../../shared/VisuallyHidden';
import { theme } from '../../styles/theme';
import ProfileEditModal from './ProfileEditModal';
import ProfileCharacters from './ProfileCharacters';
import ProfileAvatar from './ProfileAvatar';
import ProfileFeedGrid from './ProfileFeedGrid';
import ProfileRelationshipModal, {
  type RelationshipModalHandle,
} from './ProfileRelationshipModal';
import { ProfileUnavailableError } from './profileApi';
import useMemberProfile from './useMemberProfile';
import { PROFILE_PAGE_COPY } from './copy';
import type { ProfileTabHandle } from './profileTabHandle';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from '../../shared/constants';

type Tab = 'feeds' | 'characters';

const TABS: readonly {
  readonly id: Tab;
  readonly label: string;
  readonly icon: string;
}[] = [
  { id: 'feeds', label: PROFILE_PAGE_COPY.feeds, icon: fourCutAlbumIcon },
  {
    id: 'characters',
    label: PROFILE_PAGE_COPY.characters,
    icon: characterIcon,
  },
];

const SHOW_COPIED_DURATION_MS = 2_000;

interface ProfilePageProps {
  readonly own?: boolean;
}

const ProfilePage = ({ own = false }: ProfilePageProps) => {
  const userId = useParams<'userId'>().userId?.toLowerCase();
  const location = useLocation();
  const state: unknown = location.state;
  const hasLoginHistory =
    localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) !== null;
  const navigate = useNavigate();
  const goBack = (): void => {
    if (isFromApp(state)) void navigate(-1);
    else void navigate('/');
  };
  // 캐시로 프로필과 그리드가 한 번에 그려지면 자식의 layout effect가 ref 연결보다 먼저 실행된다.
  // state로 받아 main이 연결된 뒤 그리드가 다시 렌더되게 해서 스크롤을 복원한다.
  const pullToRefreshRef = useRef<PullToRefreshHandle>(null);
  const [scrollContainer, setScrollContainer] = useState<HTMLElement | null>(
    null,
  );
  const content = (
    <main css={mainStyle} ref={setScrollContainer}>
      {!hasLoginHistory ? (
        <div css={loggedOutStyle}>
          {own && <h1 css={titleStyle}>{PROFILE_PAGE_COPY.mine}</h1>}
          <div css={feedbackStyle}>
            <p>{PROFILE_PAGE_COPY.loginPrompt}</p>
            <Link css={textLinkStyle} to="/login">
              {PROFILE_PAGE_COPY.login}
            </Link>
          </div>
        </div>
      ) : (
        <>
          {own && (
            <VisuallyHidden>
              <h1>{PROFILE_PAGE_COPY.mine}</h1>
            </VisuallyHidden>
          )}
          <ProfileIdentity
            key={own ? 'own' : userId}
            own={own}
            userId={own ? undefined : userId}
            scrollContainer={scrollContainer}
            pullToRefreshRef={pullToRefreshRef}
          />
        </>
      )}
    </main>
  );

  if (!own) {
    return (
      <div css={memberLayoutStyle}>
        <PageHeader
          left={
            <button
              type="button"
              css={iconLinkStyle}
              aria-label={PROFILE_PAGE_COPY.back}
              onClick={goBack}
            >
              <img src={backIcon} alt="" />
            </button>
          }
          title={PROFILE_PAGE_COPY.member}
          right={null}
        />
        {content}
      </div>
    );
  }

  return (
    <BottomNavigationLayout
      onActiveTabReselect={(): void =>
        pullToRefreshRef.current?.scrollToTopAndRefresh()
      }
      headerRight={
        hasLoginHistory ? (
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
      {content}
    </BottomNavigationLayout>
  );
};

export default ProfilePage;

const ProfileIdentity = ({
  own,
  userId,
  scrollContainer,
  pullToRefreshRef,
}: {
  readonly own: boolean;
  readonly userId: string | undefined;
  readonly scrollContainer: HTMLElement | null;
  readonly pullToRefreshRef: Ref<PullToRefreshHandle>;
}) => {
  const { search } = useLocation();
  const [request, setRequest] = useState<ApiRequest<ProfileViewer>>(
    (): ApiRequest<ProfileViewer> => {
      const cached = getViewerCache();

      return cached === null
        ? { status: 'loading' }
        : { status: 'success', data: cached };
    },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect((): (() => void) | undefined => {
    if (getViewerCache() !== null) return;

    const controller = new AbortController();
    void getProfileViewer(controller.signal)
      .then((data): void => {
        if (controller.signal.aborted) return;
        setViewerCache(data);
        setRequest({ status: 'success', data });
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
  if (own && !viewer.hasPublicProfile) {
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
      own={own}
      userId={userId ?? viewer.id}
      viewer={viewer}
      scrollContainer={scrollContainer}
      pullToRefreshRef={pullToRefreshRef}
      onProfileSaved={(profile): void => {
        const data: ProfileViewer = { ...viewer, editableProfile: profile };
        setViewerCache(data);
        setRequest({ status: 'success', data });
      }}
    />
  );
};

const ProfileContent = ({
  own,
  userId,
  viewer,
  scrollContainer,
  pullToRefreshRef,
  onProfileSaved,
}: {
  readonly own: boolean;
  readonly userId: string;
  readonly viewer: ProfileViewer;
  readonly scrollContainer: HTMLElement | null;
  readonly pullToRefreshRef: Ref<PullToRefreshHandle>;
  readonly onProfileSaved: (profile: ProfileResponse) => void;
}) => {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const originState: unknown = location.state;
  const tab: Tab = params.get('tab') === 'characters' ? 'characters' : 'feeds';
  const selectTab = (next: Tab): void => {
    const query = new URLSearchParams(params);
    if (next === 'feeds') query.delete('tab');
    else query.set('tab', next);
    setParams(query, { replace: true, state: originState });
  };
  const modalRef = useRef<ModalHandle>(null);
  const relationshipModalRef = useRef<RelationshipModalHandle>(null);
  const activeTabRef = useRef<ProfileTabHandle>(null);
  const { request, execute, follow, toggleFollowing } = useMemberProfile(
    userId,
    viewer.id,
  );

  // 상단 프로필과 지금 보고 있는 탭의 목록을 함께 다시 받는다.
  const refresh = async (): Promise<void> => {
    await Promise.all([execute(), activeTabRef.current?.refresh()]);
  };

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
            onClick={(): void => void execute()}
          />
        )}
      </div>
    );
  }

  const profile = request.data;
  const myProfile = own ? viewer.editableProfile : null;
  const { nickname, profileImageUrl } = myProfile ?? profile;

  return (
    <PullToRefresh
      ref={pullToRefreshRef}
      onRefresh={refresh}
      placement="inside-scroller"
      loadingLabel={PROFILE_PAGE_COPY.refreshingStatus}
    >
      <section css={[profileStyle, !own && memberProfileStyle]}>
        <div css={identityStyle}>
          <ProfileAvatar
            key={profileImageUrl}
            src={profileImageUrl}
            size="large"
          />
          <div css={identityInfoStyle}>
            <h2 css={nicknameStyle}>{nickname}</h2>
            <div css={statsStyle}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(): void =>
                  relationshipModalRef.current?.open('followers')
                }
              >
                {PROFILE_PAGE_COPY.followers}{' '}
                <strong>{profile.followerCount}</strong>
              </button>
              <span css={separatorStyle} />
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(): void =>
                  relationshipModalRef.current?.open('following')
                }
              >
                {PROFILE_PAGE_COPY.following}{' '}
                <strong>{profile.followingCount}</strong>
              </button>
            </div>
          </div>
        </div>
        <div css={actionsStyle}>
          {own ? (
            myProfile && (
              <button
                type="button"
                css={profileActionStyle}
                onClick={(): void => modalRef.current?.open()}
              >
                {PROFILE_PAGE_COPY.edit}
              </button>
            )
          ) : (
            <button
              type="button"
              css={[
                profileActionStyle,
                !profile.isFollowing && followActionStyle,
              ]}
              disabled={
                follow.status === 'pending' ||
                (!viewer.hasPublicProfile && !profile.isFollowing)
              }
              onClick={(): void => void toggleFollowing()}
            >
              {follow.status === 'pending'
                ? PROFILE_PAGE_COPY.followPending
                : profile.isFollowing
                  ? PROFILE_PAGE_COPY.unfollow
                  : PROFILE_PAGE_COPY.follow}
            </button>
          )}
          <ProfileLinkCopyButton userId={userId} />
        </div>
        {!own && (
          <div css={messageStyle}>
            {follow.status === 'error' && <p role="alert">{follow.message}</p>}
            {!viewer.hasPublicProfile && !profile.isFollowing && (
              <p>{PROFILE_PAGE_COPY.unassignedFollow}</p>
            )}
          </div>
        )}
        {myProfile && (
          <ProfileEditModal
            ref={modalRef}
            profile={myProfile}
            onSaved={onProfileSaved}
          />
        )}
        <ProfileRelationshipModal
          ref={relationshipModalRef}
          nickname={nickname}
          followerCount={profile.followerCount}
          followingCount={profile.followingCount}
          userId={userId}
          viewerId={viewer.id}
        />
      </section>
      {own ? (
        <>
          <div
            css={tabsStyle}
            role="group"
            aria-label={PROFILE_PAGE_COPY.lists}
          >
            {TABS.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-pressed={tab === choice.id}
                onClick={(): void => selectTab(choice.id)}
              >
                <span css={maskIconStyle(choice.icon)} />
                {choice.label}
              </button>
            ))}
          </div>
          <div css={panelStyle}>
            {tab === 'feeds' ? (
              <ProfileFeedGrid
                ref={activeTabRef}
                userId={userId}
                scrollContainer={scrollContainer}
              />
            ) : (
              <ProfileCharacters ref={activeTabRef} />
            )}
          </div>
        </>
      ) : (
        <section css={panelStyle}>
          <h3 css={galleryTitleStyle}>
            <span css={maskIconStyle(fourCutAlbumIcon)} />
            {PROFILE_PAGE_COPY.feeds}
          </h3>
          <ProfileFeedGrid
            ref={activeTabRef}
            userId={userId}
            scrollContainer={scrollContainer}
          />
        </section>
      )}
    </PullToRefresh>
  );
};

type CopyState = 'idle' | 'copied' | 'failed';

const ProfileLinkCopyButton = ({ userId }: { readonly userId: string }) => {
  const { captureError } = useErrorTracking();
  const [copyState, setCopyState] = useState<CopyState>('idle');

  useEffect((): (() => void) | undefined => {
    if (copyState !== 'copied') return;

    const timer = window.setTimeout((): void => {
      setCopyState('idle');
    }, SHOW_COPIED_DURATION_MS);

    return (): void => window.clearTimeout(timer);
  }, [copyState]);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/users/${userId}`,
      );
      setCopyState('copied');
    } catch (error: unknown) {
      captureError(
        error instanceof Error
          ? error
          : new Error(ERROR_MESSAGES.PROFILE_LINK_COPY_FAILED),
        { feature: 'profile', operation: 'copy_link' },
      );
      setCopyState('failed');
    }
  };

  return (
    <>
      <button
        type="button"
        css={[profileActionStyle, copyState === 'copied' && copiedStyle]}
        onClick={(): void => void handleCopy()}
      >
        {copyState === 'copied' && <span css={maskIconStyle(checkIcon)} />}
        {copyState === 'copied'
          ? PROFILE_PAGE_COPY.copied
          : PROFILE_PAGE_COPY.copyLink}
      </button>
      {copyState === 'failed' && (
        <p css={copyErrorStyle} role="alert">
          {ERROR_MESSAGES.PROFILE_LINK_COPY_FAILED}
        </p>
      )}
    </>
  );
};

const mainStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: ${theme.colors.background.scrollbarThumb} transparent;
`;

const memberLayoutStyle = css`
  display: flex;
  flex-direction: column;
  height: 100%;

  & > header {
    flex-shrink: 0;
    padding: 4px 20px 0;
  }
`;

const loggedOutStyle = css`
  padding: 4px 20px 20px;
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

const maskIconStyle = (icon: string) => css`
  display: block;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  background-color: currentColor;
  mask: url(${icon}) center / contain no-repeat;
`;

const profileStyle = css`
  flex-shrink: 0;
  padding: 20px 20px 16px;
`;

const memberProfileStyle = css`
  padding-bottom: 24px;
`;

const identityStyle = css`
  display: flex;
  align-items: center;
  gap: 16px;
`;

const identityInfoStyle = css`
  min-width: 0;
`;

const nicknameStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 26px;
  font-weight: 750;
  line-height: 1.22;
  letter-spacing: -1.1px;
  overflow-wrap: anywhere;
`;

const statsStyle = css`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  button {
    min-height: 38px;
    padding: 0;
    border: 0;
    background: none;
    color: ${theme.colors.foreground.neutralMuted};
    font-size: 13px;
    cursor: pointer;
  }
  strong {
    color: ${theme.colors.foreground.neutral};
    font-variant-numeric: tabular-nums;
  }
`;

const separatorStyle = css`
  width: 1px;
  height: 12px;
  background: ${theme.colors.stroke.divider};
`;

const actionsStyle = css`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
`;

const profileActionStyle = css`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 40px;
  border: 0;
  border-radius: 9px;
  background: ${theme.colors.background.neutralSubtle};
  color: ${theme.colors.foreground.neutral};
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.3px;
  cursor: pointer;
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const followActionStyle = css`
  background: ${theme.colors.background.brandStrong};
  color: ${theme.colors.foreground.onBrand};
`;

const copiedStyle = css`
  color: ${theme.colors.foreground.positive};
`;

const copyErrorStyle = css`
  grid-column: 1 / -1;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 20px;
`;

const messageStyle = css`
  display: grid;
  gap: 8px;
  margin-top: 8px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  line-height: 20px;
  &:empty {
    display: none;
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

const tabsStyle = css`
  display: flex;
  flex-shrink: 0;
  border-bottom: 1px solid ${theme.colors.stroke.divider};
  button {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 50px;
    border: 0;
    background: none;
    color: ${theme.colors.foreground.neutralMuted};
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    color: ${theme.colors.foreground.neutral};
    font-weight: 750;
  }
  button[aria-pressed='true']::after {
    position: absolute;
    bottom: -1px;
    width: 48px;
    height: 3px;
    border-radius: 4px 4px 0 0;
    background: ${theme.colors.background.brandStrong};
    content: '';
  }
`;

const panelStyle = css`
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
`;

const galleryTitleStyle = css`
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 20px 12px;
  color: ${theme.colors.foreground.neutral};
  font-size: 17px;
  font-weight: 700;
  line-height: 24px;
  letter-spacing: -0.6px;
`;

const feedbackStyle = css`
  display: grid;
  gap: 12px;
  padding: 24px 20px;
  color: ${theme.colors.foreground.neutralMuted};
  text-align: center;
`;
