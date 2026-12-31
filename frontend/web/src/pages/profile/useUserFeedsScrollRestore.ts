import { useEffect, useLayoutEffect } from 'react';

interface UseUserFeedsScrollRestoreProps {
  readonly userId: string;
  readonly scrollContainer: HTMLElement | null;
  readonly isListReady: boolean;
}

let userFeedsScroll = 0;
let userFeedsScrollKey: string | undefined = undefined;

// 프로필은 피드 목록이 아니라 페이지 전체(main)가 스크롤되므로 그 위치를 저장한다.
const useUserFeedsScrollRestore = ({
  userId,
  scrollContainer,
  isListReady,
}: UseUserFeedsScrollRestoreProps): void => {
  useLayoutEffect(() => {
    if (userFeedsScrollKey === userId) return;

    userFeedsScroll = 0;
    userFeedsScrollKey = userId;
  }, [userId]);

  useLayoutEffect(() => {
    if (!isListReady) {
      userFeedsScroll = 0;
      return;
    }

    scrollContainer?.scrollTo({
      top: userFeedsScroll,
      behavior: 'instant',
    });
  }, [scrollContainer, isListReady]);

  // 피드 탭이 열려 있는 동안만 저장해서 캐릭터 탭의 스크롤이 위치를 덮어쓰지 않게 한다.
  useEffect(() => {
    if (!scrollContainer) return;

    const saveScroll = (): void => {
      userFeedsScroll = scrollContainer.scrollTop;
    };
    scrollContainer.addEventListener('scroll', saveScroll, { passive: true });

    return (): void =>
      scrollContainer.removeEventListener('scroll', saveScroll);
  }, [scrollContainer]);
};

export default useUserFeedsScrollRestore;
