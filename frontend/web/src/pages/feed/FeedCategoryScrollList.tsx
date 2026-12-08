import { css } from '@emotion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import chevronRightIcon from '../../assets/icons/chevron-right.svg';
import { theme } from '../../styles/theme';
import { FEED_COPY } from './copy';

// 화살표 버튼 한 번에 보이는 너비의 이만큼 넘긴다. 직전 항목 일부가 남아 위치를 잃지 않게 한다.
const SCROLL_PAGE_RATIO = 0.8;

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
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(list);
    for (const item of list.children) observer?.observe(item);
    update();
    return (): void => observer?.disconnect();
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
        <button
          type="button"
          css={[scrollButtonStyle, scrollPreviousButtonStyle]}
          onClick={() => scrollByPage(-1)}
          aria-label={FEED_COPY.previousCategories}
        >
          <span css={[scrollIconStyle, scrollPreviousIconStyle]} />
        </button>
      )}
      {scrollArrows.canScrollNext && (
        <button
          type="button"
          css={[scrollButtonStyle, scrollNextButtonStyle]}
          onClick={() => scrollByPage(1)}
          aria-label={FEED_COPY.nextCategories}
        >
          <span css={scrollIconStyle} />
        </button>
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
`;

// 터치 기기는 밀어서 넘기므로 마우스처럼 정밀한 포인터가 있을 때만 화살표를 보여준다.
const scrollButtonStyle = css`
  position: absolute;
  top: 0;
  display: none;
  align-items: center;
  width: 40px;
  height: 48px;
  padding: 0;
  border: none;
  color: ${theme.colors.foreground.neutralMuted};
  cursor: pointer;

  @media (hover: hover) and (pointer: fine) {
    display: flex;

    &:hover {
      color: ${theme.colors.foreground.neutral};
    }
  }

  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: -2px;
  }
`;

const scrollPreviousButtonStyle = css`
  left: 0;
  justify-content: flex-start;
  background: linear-gradient(
    to right,
    ${theme.colors.background.surface} 50%,
    transparent
  );
`;

const scrollNextButtonStyle = css`
  right: 0;
  justify-content: flex-end;
  background: linear-gradient(
    to left,
    ${theme.colors.background.surface} 50%,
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
