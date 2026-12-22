import { css } from '@emotion/react';
import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import heartIcon from '../../assets/icons/feed-heart-filled.svg';
import type { Feed } from '../../domain/feeds/feedList';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import DiaryImage from '../../shared/DiaryImage';
import VisuallyHidden from '../../shared/VisuallyHidden';
import { theme } from '../../styles/theme';
import { SEARCH_COPY } from './copy';

interface SearchResultListProps {
  readonly q: string;
  readonly feeds: readonly Feed[];
  /** position은 1부터 센 결과 위치다. */
  readonly onResultClick: (feedId: string, position: number) => void;
}

// 피드 상세에서 돌아오면 같은 검색어의 결과를 보던 위치로 되돌린다.
let resultScroll: { readonly q: string; readonly top: number } | null = null;

const SearchResultList = ({
  q,
  feeds,
  onResultClick,
}: SearchResultListProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect((): void => {
    if (resultScroll?.q !== q) return;

    scrollRef.current?.scrollTo({ top: resultScroll.top, behavior: 'instant' });
  }, [q]);

  return (
    <div
      ref={scrollRef}
      css={scrollStyle}
      onScroll={(event): void => {
        resultScroll = { q, top: event.currentTarget.scrollTop };
      }}
    >
      <p css={countStyle}>
        {SEARCH_COPY.resultCountLabel} <strong>{feeds.length}</strong>
        {SEARCH_COPY.resultCountUnit}
      </p>
      <ul css={gridStyle} aria-label={SEARCH_COPY.resultListLabel}>
        {feeds.map((feed, index) => (
          <li key={feed.id}>
            <Link
              to={`/feeds/${feed.id}`}
              state={FROM_APP_STATE}
              css={thumbnailStyle}
              onClick={(): void => onResultClick(feed.id, index + 1)}
            >
              <DiaryImage
                src={feed.imageUrl}
                alt={`${feed.author.nickname}의 만화 피드`}
                imageRole="thumbnail"
                css={imageStyle}
              />
              <span css={likeStyle}>
                <span aria-hidden="true" css={heartStyle} />
                <VisuallyHidden>{SEARCH_COPY.likeCountLabel}</VisuallyHidden>
                {feed.likeCount.toLocaleString('ko-KR')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p css={endStyle}>{SEARCH_COPY.resultEnd}</p>
    </div>
  );
};

export default SearchResultList;

const scrollStyle = css`
  flex: 1;
  min-height: 0;
  padding-top: 16px;
  overflow-y: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const countStyle = css`
  margin-bottom: 12px;
  padding-inline: 16px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;

  & > strong {
    color: ${theme.colors.foreground.brand};
    font-weight: 700;
  }
`;

const gridStyle = css`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 10px;
  padding-inline: 16px;
`;

const thumbnailStyle = css`
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 14px;
  background-color: ${theme.colors.background.surface};
  box-shadow:
    0 1px 2px color-mix(in srgb, ${theme.colors.shadow.neutral} 6%, transparent),
    0 6px 16px
      color-mix(in srgb, ${theme.colors.shadow.neutral} 8%, transparent);

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: 2px;
  }
`;

const imageStyle = css`
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const likeStyle = css`
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 20px 8px 6px;
  /* color-mix를 모르는 브라우저(iOS Safari 16.2 미만)용 대체 값. 없으면 흰 글자가 밝은 썸네일에 묻힌다. */
  background: linear-gradient(transparent, ${theme.colors.background.backdrop});
  background: linear-gradient(
    transparent,
    color-mix(in srgb, ${theme.colors.shadow.neutral} 28%, transparent)
  );
  color: ${theme.colors.foreground.onBrand};
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  text-shadow: 0 0 4px ${theme.colors.shadow.neutral};
  text-shadow: 0 0 4px
    color-mix(in srgb, ${theme.colors.shadow.neutral} 55%, transparent);
`;

const heartStyle = css`
  display: block;
  width: 16px;
  height: 16px;
  background-color: currentcolor;
  mask: url(${heartIcon}) center / contain no-repeat;
`;

const endStyle = css`
  margin: 24px 0 20px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  text-align: center;
`;
