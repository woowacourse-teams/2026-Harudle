import { css } from '@emotion/react';
import { useCallback, useEffect, useRef } from 'react';
import categoryChevronIcon from '../../assets/icons/feed-category-chevron.svg';
import FeedActions from '../../shared/feed/FeedActions';
import OwnFeedOptionsButton from '../../shared/feed/OwnFeedOptionsButton';
import OtherFeedOptionsButton from '../../shared/content/OtherFeedOptionsButton';
import profileFallbackImage from '../../assets/images/profile-fallback.svg';
import type { Feed } from '../../domain/feeds/feedList';
import { Link, useNavigate } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import harudleLogo from '../../assets/images/harudle-logo.webp';
import LoadingSpinner from '../../shared/LoadingSpinner';
import FeedDetailError from './FeedDetailError';
import FeedComments from './FeedComments';
import FeedCommentInput from './FeedCommentInput';
import useFeedComments from './useFeedComments';
import useFeedDetail from './useFeedDetail';
import { formatPublishedAt } from '../../shared/feed/formatPublishedAt';
import DiaryImage from '../../shared/DiaryImage';
import { theme } from '../../styles/theme';
import useFeedDetailBack from './useFeedDetailBack';
import { FROM_APP_STATE } from '../../shared/appNavigation';

interface FeedDetailContentProps {
  readonly feedId: Feed['id'];
  readonly feedPushEventId?: string;
}

const FeedDetailContent = ({
  feedId,
  feedPushEventId,
}: FeedDetailContentProps) => {
  const navigate = useNavigate();
  const handleBack = useFeedDetailBack();
  const {
    request: feedDetailRequest,
    execute: readDetail,
    updateLike,
    increaseCommentCount,
    decreaseCommentCount,
  } = useFeedDetail({ feedId });
  const comments = useFeedComments({ feedId });
  const readComments = comments.execute;
  const lastPushEventId = useRef(feedPushEventId);
  const refreshInProgress = useRef<Promise<unknown> | null>(null);
  const revalidateCommentSubmission = useRef(false);

  const refresh = useCallback((): void => {
    revalidateCommentSubmission.current = true;
    const reads = Promise.all([readDetail(true), readComments(true)]);
    refreshInProgress.current = reads;
    void reads.finally((): void => {
      if (refreshInProgress.current === reads) refreshInProgress.current = null;
    });
  }, [readDetail, readComments]);

  useEffect((): void => {
    if (
      feedPushEventId === undefined ||
      lastPushEventId.current === feedPushEventId
    )
      return;
    lastPushEventId.current = feedPushEventId;
    refresh();
  }, [feedPushEventId, refresh]);

  if (
    feedDetailRequest.status === 'idle' ||
    feedDetailRequest.status === 'loading'
  ) {
    return <LoadingSpinner />;
  }

  if (feedDetailRequest.status === 'error') {
    return <FeedDetailError errorMessage={feedDetailRequest.error.message} />;
  }

  const feed = feedDetailRequest.data;

  return (
    <div css={pageStyle}>
      <header css={pageHeaderStyle}>
        <button
          type="button"
          css={logoButtonStyle}
          onClick={() => {
            void navigate('/');
          }}
        >
          <img css={logoStyle} src={harudleLogo} alt="하루들" />
        </button>
        <button type="button" css={backButtonStyle} onClick={handleBack}>
          <img src={backIcon} alt="뒤로가기 아이콘" />
        </button>
      </header>

      <main css={contentStyle}>
        <article css={feedStyle}>
          <header css={authorStyle}>
            <div css={authorInformationStyle}>
              <Link
                css={authorLinkStyle}
                to={`/users/${feed.author.id}`}
                state={FROM_APP_STATE}
              >
                <span css={avatarStyle}>
                  <img
                    src={feed.author.profileImageUrl || profileFallbackImage}
                    alt=""
                    css={profileImageStyle}
                    onError={(event) => {
                      if (
                        event.currentTarget.getAttribute('src') !==
                        profileFallbackImage
                      ) {
                        event.currentTarget.src = profileFallbackImage;
                      }
                    }}
                  />
                </span>
                <span css={authorNameStyle}>{feed.author.nickname}</span>
              </Link>
              <span css={categoryStyle}>
                <img src={categoryChevronIcon} alt="" />
                {feed.category.name}
              </span>
              <span css={publishedAtStyle}>
                {formatPublishedAt(feed.publishedAt)}
              </span>
            </div>
            {feed.isMine ? (
              <OwnFeedOptionsButton
                feedId={feed.id}
                onDelete={() => {
                  void navigate('/');
                }}
              />
            ) : (
              <OtherFeedOptionsButton
                feedId={feed.id}
                authorId={feed.author.id}
                authorNickname={feed.author.nickname}
              />
            )}
          </header>

          <div onContextMenu={(event) => event.preventDefault()}>
            <DiaryImage
              src={feed.imageUrl}
              alt={`${feed.author.nickname}의 네컷만화`}
              imageRole="feed"
              css={comicImageStyle}
            />
          </div>
          <FeedActions
            feedId={feed.id}
            likeCount={feed.likeCount}
            likedByMe={feed.likedByMe}
            commentCount={feed.commentCount}
            shareUrl={feed.shareUrl}
            onLikeChange={(id, like): void => {
              if (refreshInProgress.current) refresh();
              else updateLike(id, like);
            }}
          />
        </article>
        <FeedComments
          request={comments.request}
          loadMoreRequest={comments.loadMoreRequest}
          onLoadMore={() => {
            void comments.loadMore();
          }}
          onDelete={(commentId): void => {
            if (refreshInProgress.current) {
              refresh();
            } else {
              comments.removeComment(commentId);
              decreaseCommentCount();
            }
          }}
          onRetry={() => {
            void comments.execute();
          }}
        />
      </main>
      {comments.request.status === 'success' && (
        <FeedCommentInput
          feedId={feedId}
          onCommentSubmitting={(): void => {
            revalidateCommentSubmission.current =
              refreshInProgress.current !== null;
          }}
          onCommentCreated={(comment) => {
            comments.addComment(comment);
            // 새로 읽은 댓글 수에 등록된 댓글이 이미 포함될 수 있다.
            if (revalidateCommentSubmission.current) {
              refresh();
              return;
            }
            increaseCommentCount();
          }}
        />
      )}
    </div>
  );
};

export default FeedDetailContent;

const feedStyle = css`
  padding: 20px 20px 16px;
`;

const authorStyle = css`
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  margin-bottom: 14px;
`;

const avatarStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background-color: ${theme.colors.background.brandWeak};
`;

const authorInformationStyle = css`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
`;

const authorLinkStyle = css`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
`;

const authorNameStyle = css`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 700;
`;

const categoryStyle = css`
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 16px;
  font-weight: 600;
`;

const publishedAtStyle = css`
  flex-shrink: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
`;

const comicImageStyle = css`
  -webkit-touch-callout: none;
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
`;

const profileImageStyle = css`
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
`;

const pageStyle = css`
  display: flex;
  flex-direction: column;
  height: 100%;
  background-color: ${theme.colors.background.surface};
  color: ${theme.colors.foreground.neutral};
`;

const pageHeaderStyle = css`
  position: relative;
  flex-shrink: 0;
  width: 100%;
  height: 56px;
`;

const logoButtonStyle = css`
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
  border: none;
  background: none;
  cursor: pointer;
`;

const logoStyle = css`
  width: 106px;
  height: 71px;
`;

const backButtonStyle = css`
  position: absolute;
  top: 8px;
  left: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
`;

const contentStyle = css`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`;
