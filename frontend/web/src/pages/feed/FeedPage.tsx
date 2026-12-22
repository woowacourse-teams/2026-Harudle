import { css } from '@emotion/react';
import { useCallback, useRef } from 'react';
import type { Category } from '../../domain/category/categoryList';
import { isFeedSort, type FeedSort } from '../../domain/feeds/feedList';
import BottomNavigationLayout from '../../shared/BottomNavigationLayout';
import FeedFilterBar from './FeedFilterBar';
import FeedItemList from './FeedItemList';
import { useNavigate, useSearchParams } from 'react-router';
import { useAnalytics } from '../../posthog/useAnalytics';
import useFeedList from './useFeedList';
import plusIcon from '../../assets/icons/plus.svg';
import searchIcon from '../../assets/icons/search.svg';
import { theme } from '../../styles/theme';
import { FEED_COPY } from './copy';
import { FEED_HORIZONTAL_PADDING } from './feedLayout';
import useDiaryGenerationId from '../../shared/useDiaryGenerationId';
import type { BottomSheetHandle } from '../../shared/BottomSheet';
import NeedLoginBottomSheet from '../../shared/NeedLoginBottomSheet';
import PullToRefresh, {
  type PullToRefreshHandle,
} from '../../shared/PullToRefresh';
import FeedNotifications from './FeedNotifications';
import useGuestTrialExperiment from './guest-trial/useGuestTrialExperiment';
import {
  toRenderedSearchEntry,
  useSearchEntryAssignment,
} from '../../posthog/searchEntryExperiment';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from '../../shared/constants';

const FEED_QUERY_KEYS = {
  CATEGORY_ID: 'categoryId',
  SORT: 'sort',
} as const;

const FeedPage = () => {
  const navigate = useNavigate();
  const loginSheetRef = useRef<BottomSheetHandle>(null);
  const pullToRefreshRef = useRef<PullToRefreshHandle>(null);
  const generationId = useDiaryGenerationId();
  const hasCompletedOAuth =
    localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) !== null;
  const { track } = useAnalytics();
  const searchEntry = toRenderedSearchEntry(useSearchEntryAssignment());
  const [searchParams, setSearchParams] = useSearchParams();

  const rawCategoryId = searchParams.get(FEED_QUERY_KEYS.CATEGORY_ID);
  const categoryId = rawCategoryId === null ? undefined : Number(rawCategoryId);
  const rawSort = searchParams.get(FEED_QUERY_KEYS.SORT);
  const sort = isFeedSort(rawSort) ? rawSort : 'LATEST';
  const {
    request,
    loadMoreRequest,
    refreshRequest,
    loadMore,
    refresh,
    updateLike,
    removeFeedFromList,
  } = useFeedList({ categoryId, sort });
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const guestTrial = useGuestTrialExperiment({
    isFeedReady: request.status === 'success',
    createButtonRef,
  });

  const handleCategoryChange = useCallback(
    (
      nextCategoryId: Category['id'] | undefined,
      categoryName: string,
    ): void => {
      if (nextCategoryId === categoryId) return;

      track('feed_category_changed', {
        feature: 'feed',
        operation: 'feed_category_change',
        previous_category_id: categoryId ?? null,
        category_id: nextCategoryId ?? null,
        category_name: categoryName,
      });
      setSearchParams((previous): URLSearchParams => {
        const next = new URLSearchParams(previous);
        if (nextCategoryId === undefined) {
          next.delete(FEED_QUERY_KEYS.CATEGORY_ID);
        } else {
          next.set(FEED_QUERY_KEYS.CATEGORY_ID, String(nextCategoryId));
        }
        return next;
      });
    },
    [categoryId, setSearchParams, track],
  );

  const handleSortChange = (nextSort: FeedSort): void => {
    setSearchParams((previous): URLSearchParams => {
      const next = new URLSearchParams(previous);
      if (nextSort === 'LATEST') {
        next.delete(FEED_QUERY_KEYS.SORT);
      } else {
        next.set(FEED_QUERY_KEYS.SORT, nextSort);
      }
      return next;
    });
  };

  const handleCreate = (): void => {
    if (!hasCompletedOAuth) {
      loginSheetRef.current?.open();
      return;
    }

    void navigate('/diary-write');
  };

  return (
    <BottomNavigationLayout
      onActiveTabReselect={(): void =>
        pullToRefreshRef.current?.scrollToTopAndRefresh()
      }
      headerLeft={
        <button
          ref={createButtonRef}
          type="button"
          aria-label={FEED_COPY.createAction}
          disabled={generationId !== null}
          css={createButtonStyle}
          onClick={guestTrial.isActive ? guestTrial.onCreate : handleCreate}
        >
          <span aria-hidden="true" css={createIconBackgroundStyle}>
            <span css={createIconStyle} />
          </span>
        </button>
      }
      headerRight={
        <>
          {searchEntry === 'pending' && (
            <span css={headerActionStyle} aria-hidden>
              <span css={searchSkeletonStyle} />
            </span>
          )}
          {searchEntry === 'header' && (
            <button
              type="button"
              aria-label={FEED_COPY.searchAction}
              css={[headerActionStyle, searchButtonStyle]}
              onClick={(): void => {
                void navigate('/search', { state: { fromFeed: true } });
              }}
            >
              <span aria-hidden="true" css={searchIconStyle} />
            </button>
          )}
          {hasCompletedOAuth && <FeedNotifications />}
        </>
      }
    >
      <main css={feedPageContentStyle}>
        <FeedFilterBar
          selectedCategoryId={categoryId}
          onCategoryChange={handleCategoryChange}
          sort={sort}
          onSortChange={handleSortChange}
        />
        <PullToRefresh
          ref={pullToRefreshRef}
          onRefresh={refresh}
          disabled={request.status === 'idle' || request.status === 'loading'}
          loadingLabel={FEED_COPY.refreshingStatus}
        >
          <FeedItemList
            categoryId={categoryId}
            sort={sort}
            onCategoryClick={handleCategoryChange}
            request={request}
            loadMoreRequest={loadMoreRequest}
            refreshRequest={refreshRequest}
            loadMore={loadMore}
            updateLike={updateLike}
            removeFeedFromList={removeFeedFromList}
          />
        </PullToRefresh>
      </main>
      <NeedLoginBottomSheet
        description={FEED_COPY.createLoginDescription}
        ref={loginSheetRef}
      />
      {guestTrial.element}
    </BottomNavigationLayout>
  );
};

export default FeedPage;

const createButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: none;
  cursor: pointer;
  transform: translateY(3px);

  &:active:not(:disabled) > span {
    background-color: color-mix(
      in srgb,
      ${theme.colors.background.brandWeak} 88%,
      ${theme.colors.background.brandSolid}
    );
  }

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
`;

const createIconBackgroundStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background-color: ${theme.colors.background.brandWeak};
`;

const createIconStyle = css`
  width: 26px;
  height: 26px;
  background-color: ${theme.colors.foreground.brand};
  mask: url(${plusIcon}) center / contain no-repeat;
`;

const headerActionStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
`;

const searchSkeletonStyle = css`
  display: block;
  width: 21px;
  height: 21px;
  border-radius: 6px;
  background-color: ${theme.colors.background.neutralSubtle};
`;

const searchButtonStyle = css`
  padding: 0;
  border: none;
  border-radius: 50%;
  background: none;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
  }
`;

const searchIconStyle = css`
  display: block;
  width: 24px;
  height: 24px;
  background-color: ${theme.colors.foreground.neutralMuted};
  mask: url(${searchIcon}) center / contain no-repeat;
`;

const feedPageContentStyle = css`
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0px;
  padding: 4px ${FEED_HORIZONTAL_PADDING}px 0 ${FEED_HORIZONTAL_PADDING}px;
  font-size: 12px;
  line-height: 1.5;
`;
