import { css } from '@emotion/react';
import { Link } from 'react-router';
import chevronRightIcon from '../../assets/icons/chevron-right.svg';
import ActionButton from '../../shared/ActionButton';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { theme } from '../../styles/theme';
import ProfileAvatar from './ProfileAvatar';
import { ProfileUnavailableError, type RelationshipList } from './profileApi';
import useUserRelationships from './useUserRelationships';
import { PROFILE_PAGE_COPY } from './copy';

const RelationshipMemberList = ({
  userId,
  viewerId,
  list,
}: {
  readonly userId: string;
  readonly viewerId: string;
  readonly list: RelationshipList;
}) => {
  const { request, loadMoreRequest, execute, loadMore } = useUserRelationships(
    userId,
    list,
  );
  const isLoadingMore = loadMoreRequest.status === 'loading';
  const loadMoreFailed = loadMoreRequest.status === 'error';
  const isOwnFollowing = list === 'following' && userId === viewerId;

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
            onClick={(): void => void execute()}
          />
        )}
      </div>
    );
  }

  const { items, hasNext } = request.data;

  return (
    <>
      {items.length === 0 ? (
        <p css={feedbackStyle}>
          {list === 'followers'
            ? PROFILE_PAGE_COPY.emptyFollowers
            : PROFILE_PAGE_COPY.emptyFollowing}
        </p>
      ) : (
        <ul css={listStyle}>
          {items.map((member) => (
            <li key={member.id}>
              <Link
                css={memberLinkStyle}
                to={`/users/${member.id}`}
                state={FROM_APP_STATE}
              >
                <ProfileAvatar
                  key={member.profileImageUrl}
                  src={member.profileImageUrl}
                  size="small"
                />
                <span css={nicknameStyle}>{member.nickname}</span>
                <span css={followingStyle}>
                  {/* 내 팔로잉 목록은 모두 팔로잉이라 표시가 정보를 주지 않는다. */}
                  {member.isFollowing &&
                    !isOwnFollowing &&
                    PROFILE_PAGE_COPY.following}
                </span>
                <span css={chevronStyle} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hasNext && (
        <div css={feedbackStyle}>
          {loadMoreFailed && <p role="alert">{PROFILE_PAGE_COPY.moreError}</p>}
          <ActionButton
            label={
              isLoadingMore
                ? PROFILE_PAGE_COPY.loading
                : loadMoreFailed
                  ? PROFILE_PAGE_COPY.retry
                  : PROFILE_PAGE_COPY.more
            }
            variant="secondary"
            disabled={isLoadingMore}
            onClick={(): void => void loadMore()}
          />
        </div>
      )}
    </>
  );
};

export default RelationshipMemberList;

const listStyle = css`
  padding: 8px 0;
`;

const memberLinkStyle = css`
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto 18px;
  align-items: center;
  column-gap: 12px;
  height: 60px;
  padding: 0 16px 0 20px;
  color: ${theme.colors.foreground.neutral};
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  text-decoration: none;
  &:active {
    background: ${theme.colors.background.neutralSubtle};
  }
`;

const nicknameStyle = css`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
`;

const followingStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  font-weight: 500;
`;

const chevronStyle = css`
  width: 18px;
  height: 18px;
  background-color: ${theme.colors.foreground.neutralMuted};
  mask: url(${chevronRightIcon}) center / contain no-repeat;
`;

const feedbackStyle = css`
  display: grid;
  gap: 12px;
  margin: 16px 0;
  padding: 0 20px;
  color: ${theme.colors.foreground.neutralMuted};
  text-align: center;
`;
