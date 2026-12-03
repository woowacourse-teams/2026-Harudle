import { css } from '@emotion/react';
import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import dismissIcon from '../../assets/icons/dismiss.svg';
import searchIcon from '../../assets/icons/search.svg';
import {
  toRenderedSearchEntry,
  toSearchEntryEventProperties,
  useSearchEntryAssignment,
  useSearchEntryExposure,
  type RenderedSearchEntry,
} from '../../posthog/searchEntryExperiment';
import { useAnalytics } from '../../posthog/useAnalytics';
import ActionButton from '../../shared/ActionButton';
import BottomNavigation from '../../shared/BottomNavigation';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { theme } from '../../styles/theme';
import {
  RECOMMEND,
  SEARCH_QUERY_KEY,
  SEARCH_QUERY_MAX_LENGTH,
} from './constants';
import { SEARCH_COPY } from './copy';
import { getSearchErrorMessage } from './searchErrors';
import { getSearchDepth } from './searchHistory';
import SearchResultList from './SearchResultList';
import useSearchInput from './useSearchInput';
import useFeedSearch from './useFeedSearch';

const isFromFeed = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  'fromFeed' in state &&
  state.fromFeed === true;

const getEntryPoint = (state: unknown): 'header_icon' | 'tab' | 'other' => {
  if (isFromFeed(state)) return 'header_icon';
  if (
    typeof state === 'object' &&
    state !== null &&
    'searchEntry' in state &&
    state.searchEntry === 'tab'
  ) {
    return 'tab';
  }
  return 'other';
};

interface SearchFrame {
  readonly back: 'button' | 'skeleton' | 'none';
  readonly hasBottomNavigation: boolean;
}

// 그룹별 검색 화면의 틀. A안은 뒤로 가기만, B안은 하단 탭만 둔다.
// pending은 /search로 바로 들어와 그룹을 아직 모를 때로, 두 자리를 스켈레톤으로 둔다.
// 하단 탭 자리의 스켈레톤은 BottomNavigation이 그린다.
const SEARCH_FRAMES: Readonly<Record<RenderedSearchEntry, SearchFrame>> = {
  header: { back: 'button', hasBottomNavigation: false },
  tab: { back: 'none', hasBottomNavigation: true },
  pending: { back: 'skeleton', hasBottomNavigation: true },
};

// 피드 상세에서 돌아와 같은 기록으로 다시 열릴 때는 진입으로 세지 않는다.
const enteredLocationKeys = new Set<string>();

// iOS 16.4 미만 Safari가 lookbehind를 지원하지 않아 문장 끝 부호까지 묶어 찾는다.
const splitSentences = (message: string): string[] =>
  message.match(/[^.!?]+[.!?]*/g)?.map((sentence) => sentence.trim()) ?? [
    message,
  ];

const SearchPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;
  const [searchParams] = useSearchParams();
  const q = searchParams.get(SEARCH_QUERY_KEY)?.trim() ?? '';
  const input = useSearchInput(q);
  const { request, retry } = useFeedSearch(q);
  const inputRef = useRef<HTMLInputElement>(null);
  const { track } = useAnalytics();
  const searchEntry = useSearchEntryAssignment();
  useSearchEntryExposure(searchEntry);
  const frame = SEARCH_FRAMES[toRenderedSearchEntry(searchEntry)];

  const trackEntered = useEffectEvent((): void => {
    if (enteredLocationKeys.has(location.key)) return;

    enteredLocationKeys.add(location.key);
    track('search_screen_entered', {
      entry: getEntryPoint(state),
      ...toSearchEntryEventProperties(searchEntry),
    });
  });

  useEffect((): void => {
    trackEntered();
  }, []);

  // 검색어를 제출하면 기록이 바뀐다. 상세에서 그 기록으로 돌아와도 새 진입으로 세지 않는다.
  useEffect((): void => {
    enteredLocationKeys.add(location.key);
  }, [location.key]);

  // 판단 지표가 제출 비율이라 빈 검색어를 빼고 제출마다 한 번만 기록한다.
  const submitQuery = (query: string, method: 'enter' | 'chip'): void => {
    const trimmedQuery = query.trim();
    if (trimmedQuery !== '') {
      track('search_query_submitted', {
        method,
        query_length: trimmedQuery.length,
        ...toSearchEntryEventProperties(searchEntry),
      });
    }
    input.submit(query);
  };

  const handleResultClick = (
    feedId: string,
    position: number,
    resultCount: number,
  ): void => {
    track('search_result_clicked', {
      feed_id: feedId,
      position,
      result_count: resultCount,
      ...toSearchEntryEventProperties(searchEntry),
    });
  };

  const handleBack = (): void => {
    if (isFromFeed(state)) {
      void navigate(-(getSearchDepth(state) + 1));
      return;
    }

    void navigate('/', { replace: true });
  };

  // q는 마지막 검색어

  const renderContent = (): ReactNode => {
    switch (request.status) {
      case 'idle':
        return (
          <section css={recommendationStyle}>
            <h2 css={recommendationTitleStyle}>
              {SEARCH_COPY.recommendationTitle}
            </h2>
            <ul
              css={chipListStyle}
              aria-label={SEARCH_COPY.recommendationListLabel}
            >
              {RECOMMEND.map((keyword) => (
                <li key={keyword}>
                  <button
                    type="button"
                    css={chipStyle}
                    onClick={(): void => submitQuery(keyword, 'chip')}
                  >
                    {keyword}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      case 'loading':
        return <LoadingSpinner />;
      case 'error':
        return (
          <div css={statusStyle}>
            <p css={statusCopyStyle} role="alert">
              {splitSentences(getSearchErrorMessage(request.error)).map(
                (sentence) => (
                  <span key={sentence} css={sentenceStyle}>
                    {sentence}
                  </span>
                ),
              )}
            </p>
            <div css={retryButtonBoxStyle}>
              <ActionButton
                label={SEARCH_COPY.retry}
                variant="secondary"
                onClick={retry}
              />
            </div>
          </div>
        );
      case 'success':
        return request.data.items.length === 0 ? (
          <div css={statusStyle}>
            <h2 css={emptyTitleStyle}>{SEARCH_COPY.emptyTitle}</h2>
            <p css={statusCopyStyle}>{SEARCH_COPY.emptyDescription}</p>
          </div>
        ) : (
          <SearchResultList
            q={q}
            feeds={request.data.items}
            onResultClick={(feedId, position): void =>
              handleResultClick(feedId, position, request.data.items.length)
            }
          />
        );
    }
  };

  return (
    <div css={pageStyle}>
      <header css={headerStyle(frame.back !== 'none')}>
        {frame.back === 'button' && (
          <button type="button" css={backButtonStyle} onClick={handleBack}>
            <img src={backIcon} alt="뒤로가기 아이콘" />
          </button>
        )}
        {frame.back === 'skeleton' && (
          <span css={backSlotStyle} aria-hidden>
            <span css={backSkeletonStyle} />
          </span>
        )}
        <form
          role="search"
          css={fieldStyle}
          onSubmit={(event): void => {
            event.preventDefault();
            inputRef.current?.blur();
            submitQuery(input.value, 'enter');
          }}
        >
          <span aria-hidden="true" css={iconStyle(searchIcon, 18)} />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            maxLength={SEARCH_QUERY_MAX_LENGTH}
            aria-label={SEARCH_COPY.inputLabel}
            placeholder={SEARCH_COPY.inputPlaceholder}
            css={inputStyle}
            value={input.value}
            onChange={(event): void => input.change(event.target.value)}
          />
          {input.value !== '' && (
            <button
              type="button"
              aria-label={SEARCH_COPY.clearAction}
              css={clearButtonStyle}
              onClick={(): void => {
                input.clear();
                inputRef.current?.focus();
              }}
            >
              <span aria-hidden="true" css={clearIconStyle} />
            </button>
          )}
        </form>
      </header>
      <main css={contentStyle}>{renderContent()}</main>
      {frame.hasBottomNavigation && <BottomNavigation />}
    </div>
  );
};

export default SearchPage;

const pageStyle = css`
  display: flex;
  flex-direction: column;
  height: 100%;
`;

const headerStyle = (hasBackSlot: boolean) => css`
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 12px 16px 8px ${hasBackSlot ? 8 : 16}px;
`;

const backSlotStyle = css`
  display: grid;
  flex: 0 0 32px;
  place-items: center;
  width: 32px;
  height: 32px;
`;

const backSkeletonStyle = css`
  display: block;
  width: 21px;
  height: 21px;
  border-radius: 6px;
  background-color: ${theme.colors.background.neutralSubtle};
`;

const backButtonStyle = css`
  display: grid;
  flex: 0 0 32px;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;

  & > img {
    width: 24px;
    height: 24px;
  }
`;

const fieldStyle = css`
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 44px;
  padding-inline: 16px 12px;
  border-radius: 22px;
  background-color: ${theme.colors.background.neutralSubtle};
`;

const iconStyle = (icon: string, size: number) => css`
  display: block;
  flex-shrink: 0;
  width: ${size}px;
  height: ${size}px;
  background-color: ${theme.colors.foreground.placeholder};
  mask: url(${icon}) center / contain no-repeat;
`;

const inputStyle = css`
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: none;
  appearance: none;
  background: transparent;
  color: ${theme.colors.foreground.neutral};
  font: inherit;
  font-size: 16px;
  font-weight: 400;
  line-height: 22px;

  &::placeholder {
    color: ${theme.colors.foreground.placeholder};
    opacity: 1;
  }

  &::-webkit-search-cancel-button {
    display: none;
  }
`;

const clearButtonStyle = css`
  display: grid;
  flex: 0 0 18px;
  place-items: center;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background-color: ${theme.colors.foreground.placeholder};
  cursor: pointer;
`;

const clearIconStyle = css`
  display: block;
  width: 10px;
  height: 10px;
  background-color: ${theme.colors.foreground.onBrand};
  mask: url(${dismissIcon}) center / contain no-repeat;
`;

const contentStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
`;

const recommendationStyle = css`
  padding: 20px 16px 0;
`;

const recommendationTitleStyle = css`
  margin-bottom: 12px;
  color: ${theme.colors.foreground.neutral};
  font-size: 16px;
  font-weight: 700;
  line-height: 22px;
`;

const chipListStyle = css`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const chipStyle = css`
  height: 36px;
  padding: 0 14px;
  border: 1px solid ${theme.colors.stroke.brandWeak};
  border-radius: 18px;
  background-color: ${theme.colors.background.brandWeak};
  color: ${theme.colors.foreground.brand};
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: 2px;
  }
`;

const statusStyle = css`
  padding: 100px 20px 0;
  text-align: center;
`;

const emptyTitleStyle = css`
  margin-bottom: 12px;
  color: ${theme.colors.foreground.neutral};
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
`;

const statusCopyStyle = css`
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 14px;
  font-weight: 400;
  line-height: 21px;
  word-break: keep-all;
`;

const sentenceStyle = css`
  display: block;
`;

const retryButtonBoxStyle = css`
  margin-top: 16px;
`;
