import { css } from '@emotion/react';
import { useCallback, type ReactNode } from 'react';
import { Link } from 'react-router';
import profileFallbackImage from '../../assets/images/profile-fallback.svg';
import type { Feed } from '../../domain/feeds/feedList';
import ActionButton from '../../shared/ActionButton';
import DiaryImage from '../../shared/DiaryImage';
import { formatPublishedAt } from '../../shared/feed/formatPublishedAt';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { theme } from '../../styles/theme';
import {
  getMemberFeeds,
  getRelationships,
  ProfileUnavailableError,
  type ProfileListPage,
  type ProfileMember,
  type RelationshipList,
} from './profileApi';
import useProfileList from './useProfileList';
import { PROFILE_PAGE_COPY } from './copy';

export const ProfileAvatar = ({ src }: { readonly src: string }) => (
  <img
    src={src || profileFallbackImage}
    alt=""
    width={48}
    height={48}
    css={avatarStyle}
    onError={(event): void => {
      if (event.currentTarget.getAttribute('src') !== profileFallbackImage) {
        event.currentTarget.src = profileFallbackImage;
      }
    }}
  />
);

export const ProfileFeeds = ({ userId }: { readonly userId: string }) => {
  const loadPage = useCallback(
    (
      cursor: string | null,
      signal: AbortSignal,
    ): Promise<ProfileListPage<Feed>> => getMemberFeeds(userId, cursor, signal),
    [userId],
  );

  return (
    <ProfileList
      loadPage={loadPage}
      grid
      empty={PROFILE_PAGE_COPY.emptyFeeds}
      renderItem={(feed): ReactNode => (
        <Link
          to={`/feeds/${feed.id}`}
          state={{ fromProfile: true }}
          aria-label={`${formatPublishedAt(feed.publishedAt)} 게시 만화 보기`}
        >
          <DiaryImage
            src={feed.imageUrl}
            alt=""
            imageRole="feed"
            css={comicStyle}
          />
        </Link>
      )}
    />
  );
};

export const ProfileRelationships = ({
  userId,
  viewerId,
  list,
}: {
  readonly userId: string;
  readonly viewerId: string;
  readonly list: RelationshipList;
}) => {
  const loadPage = useCallback(
    (
      cursor: string | null,
      signal: AbortSignal,
    ): Promise<ProfileListPage<ProfileMember>> =>
      getRelationships(userId, list, cursor, signal),
    [list, userId],
  );

  return (
    <ProfileList
      loadPage={loadPage}
      empty={
        list === 'followers'
          ? PROFILE_PAGE_COPY.emptyFollowers
          : PROFILE_PAGE_COPY.emptyFollowing
      }
      renderItem={(member): ReactNode => (
        <Link
          css={memberLinkStyle}
          to={member.id === viewerId ? '/mypage' : `/users/${member.id}`}
          state={{ fromApp: true }}
        >
          <ProfileAvatar
            key={member.profileImageUrl}
            src={member.profileImageUrl}
          />
          <span css={nicknameStyle}>{member.nickname}</span>
          {member.isFollowing && (
            <span css={followingStyle}>{PROFILE_PAGE_COPY.following}</span>
          )}
        </Link>
      )}
    />
  );
};

const ProfileList = <T extends { readonly id: string }>({
  loadPage,
  grid = false,
  empty,
  renderItem,
}: {
  readonly loadPage: (
    cursor: string | null,
    signal: AbortSignal,
  ) => Promise<ProfileListPage<T>>;
  readonly grid?: boolean;
  readonly empty: string;
  readonly renderItem: (item: T) => ReactNode;
}) => {
  const { request, pending, loadMoreFailed, loadMore, retry } =
    useProfileList(loadPage);

  if (request.status === 'idle' || request.status === 'loading')
    return <LoadingSpinner />;
  if (request.status === 'error') {
    const unavailable = request.error instanceof ProfileUnavailableError;
    return (
      <div css={feedbackStyle}>
        <p role="alert">
          {unavailable ? request.error.message : PROFILE_PAGE_COPY.listError}
        </p>
        {!unavailable && (
          <ActionButton
            label={PROFILE_PAGE_COPY.retry}
            variant="secondary"
            onClick={(): void => void retry()}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {request.data.items.length === 0 ? (
        <p css={feedbackStyle}>{empty}</p>
      ) : (
        <ul css={grid ? comicGridStyle : memberListStyle}>
          {request.data.items.map((item) => (
            <li key={item.id}>{renderItem(item)}</li>
          ))}
        </ul>
      )}
      {request.data.hasNext && (
        <div css={feedbackStyle}>
          {loadMoreFailed && <p role="alert">{PROFILE_PAGE_COPY.moreError}</p>}
          <ActionButton
            label={
              pending
                ? PROFILE_PAGE_COPY.loading
                : loadMoreFailed
                  ? PROFILE_PAGE_COPY.retry
                  : PROFILE_PAGE_COPY.more
            }
            variant="secondary"
            disabled={pending}
            onClick={(): void => void loadMore()}
          />
        </div>
      )}
    </>
  );
};

const avatarStyle = css`
  display: block;
  flex-shrink: 0;
  border-radius: 50%;
  background: ${theme.colors.background.neutralSubtle};
  object-fit: cover;
`;

const comicGridStyle = css`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  a {
    display: block;
    border-radius: 12px;
    overflow: hidden;
  }
`;

const comicStyle = css`
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
  background: ${theme.colors.background.neutralSubtle};
`;

const memberListStyle = css`
  > li + li {
    border-top: 1px solid ${theme.colors.stroke.divider};
  }
`;

const memberLinkStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  color: ${theme.colors.foreground.neutral};
  text-decoration: none;
`;

const nicknameStyle = css`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 650;
`;

const followingStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 14px;
`;

const feedbackStyle = css`
  display: grid;
  gap: 12px;
  margin: 16px 0;
  color: ${theme.colors.foreground.neutralMuted};
  text-align: center;
`;
