import { type RefObject, useEffect } from 'react';

// 화면을 덮는 고정 레이어의 아래쪽 중 보이는 영역 밖으로 밀려난 높이다.
// 앱 안 브라우저가 내용 위에 띠(아이폰 사파리의 앱 열기 배너 등)를 끼우면 고정 레이어는
// 크기를 그대로 둔 채 띠만큼 아래로 밀리고, 줄어든 높이는 visualViewport에만 나타난다.
export const hiddenBottom = (
  layoutHeight: number,
  visibleTop: number,
  visibleHeight: number,
): number => Math.max(0, Math.round(layoutHeight - visibleTop - visibleHeight));

const isTyping = (): boolean =>
  document.activeElement instanceof HTMLInputElement ||
  document.activeElement instanceof HTMLTextAreaElement;

// 가려진 높이를 --village-cover로 내려 아래에 붙는 단추 묶음과 창을 그만큼 올린다.
export const useViewportCover = (ref: RefObject<HTMLElement | null>): void => {
  useEffect((): (() => void) | undefined => {
    const root = ref.current;
    const viewport = window.visualViewport;
    if (!root || !viewport) return undefined;
    const measure = (): void => {
      // 글을 쓰는 동안 줄어든 높이는 키보드다. 키보드에 맞춰 창을 옮기지 않던 모습을 지킨다.
      if (isTyping()) return;
      const cover = hiddenBottom(
        root.clientHeight,
        viewport.offsetTop,
        viewport.height,
      );
      root.style.setProperty('--village-cover', `${cover}px`);
    };
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return (): void => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, [ref]);
};
