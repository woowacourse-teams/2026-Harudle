import { css } from '@emotion/react';
import type { RefObject } from 'react';
import { Link } from 'react-router';
import ActionButton from '../../shared/ActionButton';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import DiaryImage from '../../shared/DiaryImage';
import { formatPublishedAt } from '../../shared/feed/formatPublishedAt';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { theme } from '../../styles/theme';
import { ProfileUnavailableError } from './profileApi';
import useUserFeeds from './useUserFeeds';
import useUserFeedsScrollRestore from './useUserFeedsScrollRestore';
import { PROFILE_PAGE_COPY } from './copy';

interface ProfileFeedGridProps {
  readonly userId: string;
  readonly scrollContainerRef: RefObject<HTMLElement | null>;
}

const ProfileFeedGrid = ({
  userId,
  scrollContainerRef,
}: ProfileFeedGridProps) => {
  const { request, loadMoreRequest, execute, loadMore } = useUserFeeds(userId);
  useUserFeedsScrollRestore({
    userId,
    scrollContainerRef,
    isListReady: request.status === 'success',
  });
  const isLoadingMore = loadMoreRequest.status === 'loading';
  const loadMoreFailed = loadMoreRequest.status === 'error';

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
        <p css={feedbackStyle}>{PROFILE_PAGE_COPY.emptyFeeds}</p>
      ) : (
        <ul css={gridStyle}>
          {items.map((feed) => (
            <li key={feed.id}>
              <Link
                to={`/feeds/${feed.id}`}
                state={FROM_APP_STATE}
                aria-label={`${formatPublishedAt(feed.publishedAt)} 게시 만화 보기`}
              >
                <DiaryImage
                  src={feed.imageUrl}
                  alt=""
                  imageRole="feed"
                  css={comicStyle}
                />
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

export default ProfileFeedGrid;

const gridStyle = css`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  a {
    display: block;
  }
`;

const comicStyle = css`
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
`;

const feedbackStyle = css`
  display: grid;
  gap: 12px;
  margin: 16px 0;
  padding: 0 20px;
  color: ${theme.colors.foreground.neutralMuted};
  text-align: center;
`;
