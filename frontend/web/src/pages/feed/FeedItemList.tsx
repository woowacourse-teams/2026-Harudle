import { useToastContext } from '../../shared/ToastContext';
import { css } from '@emotion/react';
import { useEffect } from 'react';
import type { Feed, FeedListRequest } from '../../domain/feeds/feedList';
import LoadingSpinner from '../../shared/LoadingSpinner';
import FeedEmpty from './FeedEmpty';
import FeedError from './FeedError';
import type { FeedListState } from './useFeedList';
import FeedItem from './FeedItem';
import ActionButton from '../../shared/ActionButton';
import { FEED_COPY } from './copy';
import useFeedScrollRestore from './useFeedScrollRestore';
import { theme } from '../../styles/theme';
import { FEED_HORIZONTAL_PADDING } from './feedLayout';
import SantaVillageEntry from '../../events/santa-village/entry/SantaVillageEntry';

interface FeedItemListProps
  extends
    Pick<FeedListRequest, 'categoryId' | 'sort'>,
    Pick<
      FeedListState,
      | 'request'
      | 'loadMoreRequest'
      | 'refreshRequest'
      | 'loadMore'
      | 'updateLike'
      | 'removeFeedFromList'
    > {
  readonly onCategoryClick: (
    categoryId: Feed['category']['id'],
    categoryName: string,
  ) => void;
}

const FeedItemList = ({
  categoryId,
  sort,
  onCategoryClick,
  request,
  loadMoreRequest,
  refreshRequest,
  loadMore,
  updateLike,
  removeFeedFromList,
}: FeedItemListProps) => {
  const { addToast } = useToastContext();
  const { targetScrollRef, setFeedScroll } = useFeedScrollRestore({
    categoryId,
    sort,
    isListReady: request.status === 'success',
  });
  const isLoadingMore = loadMoreRequest.status === 'loading';
  const isRefreshing = refreshRequest.status === 'loading';

  useEffect(() => {
    if (loadMoreRequest.status === 'error') {
      addToast({ type: 'error', message: FEED_COPY.loadMoreError }, 2000);
    }
  }, [loadMoreRequest, addToast]);

  useEffect(() => {
    if (refreshRequest.status === 'error') {
      addToast({ type: 'error', message: FEED_COPY.refreshError }, 2000);
    }
  }, [refreshRequest, addToast]);

  if (request.status === 'idle' || request.status === 'loading') {
    return <LoadingSpinner />;
  }

  if (request.status === 'error') {
    return <FeedError errorMessage={request.error.message} />;
  }

  const { items, hasNext } = request.data;
  const isEmpty = items.length === 0 && !hasNext;
  if (isEmpty && categoryId !== undefined) return <FeedEmpty />;

  return (
    <div
      css={feedItemListStyle}
      ref={targetScrollRef}
      onScroll={(event) => {
        setFeedScroll(event.currentTarget.scrollTop);
      }}
    >
      <ul aria-label="피드">
        {categoryId === undefined && (
          <SantaVillageEntry refreshing={isRefreshing} />
        )}
        {items.map((item) => (
          <FeedItem
            key={item.id}
            feed={item}
            onCategoryClick={onCategoryClick}
            onLikeChange={updateLike}
            onDelete={removeFeedFromList}
          />
        ))}
      </ul>
      {isEmpty && <FeedEmpty />}

      {hasNext && (
        <div css={loadMoreStyle}>
          <ActionButton
            variant="secondary"
            label={
              isLoadingMore
                ? FEED_COPY.loadingMoreAction
                : FEED_COPY.loadMoreAction
            }
            disabled={isLoadingMore || isRefreshing}
            onClick={() => {
              void loadMore();
            }}
          />
        </div>
      )}
    </div>
  );
};

export default FeedItemList;

const feedItemListStyle = css`
  display: flex;
  flex-direction: column;
  // 스크롤바가 콘텐츠 옆이 아니라 화면 오른쪽 끝에 붙도록 부모의 좌우 여백을 스크롤 영역 안으로 옮긴다.
  margin: 0 -${FEED_HORIZONTAL_PADDING}px;
  padding: 0 ${FEED_HORIZONTAL_PADDING}px;
  overflow-y: auto;
  // 맨 위에서 당길 때 브라우저 기본 새로고침과 튕김 대신 직접 만든 당겨서 새로고침이 동작하게 한다.
  overscroll-behavior-y: none;
  scrollbar-width: thin;
  scrollbar-color: ${theme.colors.background.scrollbarThumb} transparent;
`;

const loadMoreStyle = css`
  flex-shrink: 0;
  padding: 16px 0 24px;
`;
