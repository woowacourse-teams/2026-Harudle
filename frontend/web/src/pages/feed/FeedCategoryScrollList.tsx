import { css } from '@emotion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import chevronRightIcon from '../../assets/icons/chevron-right.svg';
import { theme } from '../../styles/theme';
import { FEED_COPY } from './copy';

// 화살표 버튼 한 번에 보이는 너비의 이만큼 넘긴다. 직전 항목 일부가 남아 위치를 잃지 않게 한다.
const SCROLL_PAGE_RATIO = 0.8;
// 화살표가 목록 양 끝을 덮는 폭. 화살표 밑에 걸친 카테고리를 고르면 이만큼 안쪽으로 옮겨 보이게 한다.
const SCROLL_ARROW_WIDTH = 64;

interface ScrollArrows {
  readonly canScrollPrevious: boolean;
  readonly canScrollNext: boolean;
}

interface FeedCategoryScrollListProps {
  readonly children: ReactNode;
}

// 스크롤과 크기 변화마다 부르므로, 화살표가 그대로면 이전 상태를 돌려줘 다시 그리지 않는다.
const toScrollArrows = (
  list: HTMLElement,
): ((previous: ScrollArrows) => ScrollArrows) => {
  const maxScrollLeft = list.scrollWidth - list.clientWidth;
  // 확대 배율에 따라 scrollLeft가 소수로 끝나므로 1px 이내는 끝에 닿은 것으로 본다.
  const canScrollPrevious = list.scrollLeft > 1;
  const canScrollNext = list.scrollLeft < maxScrollLeft - 1;
  return (previous) =>
    previous.canScrollPrevious === canScrollPrevious &&
    previous.canScrollNext === canScrollNext
      ? previous
      : { canScrollPrevious, canScrollNext };
};

const FeedCategoryScrollList = ({ children }: FeedCategoryScrollListProps) => {
  const listRef = useRef<HTMLUListElement>(null);
  const [scrollArrows, setScrollArrows] = useState<ScrollArrows>({
    canScrollPrevious: false,
    canScrollNext: false,
  });

  useEffect((): (() => void) | void => {
    const list = listRef.current;
    if (!list) return;

    const update = (): void => setScrollArrows(toScrollArrows(list));
    const observer = new ResizeObserver(update);
    observer.observe(list);
    for (const item of list.children) observer.observe(item);
    update();
    return (): void => observer.disconnect();
  }, []);

  const scrollByPage = (direction: -1 | 1): void => {
    const list = listRef.current;
    if (!list) return;
    list.scrollBy({
      left: direction * list.clientWidth * SCROLL_PAGE_RATIO,
      behavior: 'smooth',
    });
  };

  return (
    <div
      css={scrollListStyle}
      // 화살표는 목록 밖에 겹쳐 있으므로 화살표 위에서 굴린 휠도 목록을 넘기도록 감싼 요소에서 받는다.
      onWheel={(event): void => {
        const list = listRef.current;
        if (!list || event.deltaX !== 0 || event.shiftKey || event.ctrlKey)
          return;
        list.scrollLeft += event.deltaY;
      }}
    >
      <ul
        ref={listRef}
        css={categoryOptionsStyle}
        onScroll={(event): void => {
          setScrollArrows(toScrollArrows(event.currentTarget));
        }}
        aria-label="카테고리"
      >
        {children}
      </ul>
      {scrollArrows.canScrollPrevious && (
        <div css={[scrollArrowStyle, scrollPreviousArrowStyle]}>
          <button
            type="button"
            css={scrollButtonStyle}
            onClick={() => scrollByPage(-1)}
            aria-label={FEED_COPY.previousCategories}
          >
            <span css={[scrollIconStyle, scrollPreviousIconStyle]} />
          </button>
        </div>
      )}
      {scrollArrows.canScrollNext && (
        <div css={[scrollArrowStyle, scrollNextArrowStyle]}>
          <button
            type="button"
            css={scrollButtonStyle}
            onClick={() => scrollByPage(1)}
            aria-label={FEED_COPY.nextCategories}
          >
            <span css={scrollIconStyle} />
          </button>
        </div>
      )}
    </div>
  );
};

export default FeedCategoryScrollList;

const scrollListStyle = css`
  position: relative;
  display: flex;
  min-width: 0;
`;

const categoryOptionsStyle = css`
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  height: 48px;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (hover: hover) and (pointer: fine) {
    scroll-padding-inline: ${SCROLL_ARROW_WIDTH}px;
  }
`;

// 터치 기기는 밀어서 넘기므로 마우스처럼 정밀한 포인터가 있을 때만 화살표를 보여준다.
// 필터 바 아래 구분선을 덮지 않도록 아래 2px은 비운다.
// 흐려지는 부분은 클릭을 통과시켜 밑에 걸친 카테고리를 고를 수 있게 하고, 아이콘 버튼만 클릭을 받는다.
const scrollArrowStyle = css`
  position: absolute;
  top: 0;
  bottom: 2px;
  display: none;
  align-items: center;
  width: ${SCROLL_ARROW_WIDTH}px;
  pointer-events: none;

  @media (hover: hover) and (pointer: fine) {
    display: flex;
  }
`;

const scrollButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 100%;
  padding: 0;
  border: none;
  background: none;
  color: ${theme.colors.foreground.neutralMuted};
  cursor: pointer;
  pointer-events: auto;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: ${theme.colors.foreground.neutral};
    }
  }

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: -2px;
  }
`;

const scrollPreviousArrowStyle = css`
  left: 0;
  justify-content: flex-start;
  background: linear-gradient(
    to right,
    ${theme.colors.background.surface} 40%,
    transparent
  );
`;

const scrollNextArrowStyle = css`
  right: 0;
  justify-content: flex-end;
  background: linear-gradient(
    to left,
    ${theme.colors.background.surface} 40%,
    transparent
  );
`;

const scrollIconStyle = css`
  width: 20px;
  height: 20px;
  background-color: currentColor;
  mask: url(${chevronRightIcon}) center / contain no-repeat;
`;

const scrollPreviousIconStyle = css`
  transform: scaleX(-1);
`;
