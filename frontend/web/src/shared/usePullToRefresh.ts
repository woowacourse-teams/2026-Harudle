import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, TouchEvent } from 'react';

export type PullToRefreshPhase = 'idle' | 'pulling' | 'ready' | 'loading';

// around-scroller: 스크롤 영역을 감싸 남은 높이를 채운다.
// inside-scroller: 스크롤 영역 안에서 콘텐츠 높이만큼 늘어난다.
export type PullToRefreshPlacement = 'around-scroller' | 'inside-scroller';

export const PULL_TO_REFRESH_THRESHOLD = 88;
// 손가락이 움직인 거리보다 화면을 덜 움직여 당기는 저항감을 준다.
const PULL_RESISTANCE = 0.75;
// 탭으로 시작한 새로고침은 응답이 빨라도 진행 중임을 알아볼 수 있게 최소 이 시간만큼 보여 준다.
const MINIMUM_TAP_REFRESH_MS = 500;
// 맨 위로 올라가는 스크롤을 이 시간까지만 기다린다.
const SCROLL_TO_TOP_TIMEOUT_MS = 1000;

interface PullOrigin {
  readonly y: number;
  readonly scroller: Element;
}

const isScrollableY = (element: Element): boolean =>
  element.scrollHeight > element.clientHeight &&
  ['auto', 'scroll'].includes(getComputedStyle(element).overflowY);

// 루트가 감싼 스크롤 영역을 찾는다. 문서 순서로 처음 만나는 스크롤 영역이다.
const findInnerScroller = (root: Element): Element | null => {
  for (const element of root.querySelectorAll('*')) {
    if (isScrollableY(element)) return element;
  }

  return null;
};

// 터치한 위치에서 실제로 스크롤 중인 가장 가까운 요소가 맨 위일 때만 당기기를 시작한다.
// 스크롤 영역이 루트 안에 있을 수도, 루트를 감쌀 수도 있어 문서 끝까지 찾는다.
const findScroller = (from: Element, root: Element): Element => {
  let element: Element | null = from;

  while (element) {
    if (isScrollableY(element)) return element;
    element = element.parentElement;
  }

  return root;
};

interface UsePullToRefreshProps {
  readonly onRefresh: () => Promise<void>;
  readonly disabled: boolean;
  readonly placement: PullToRefreshPlacement;
}

const usePullToRefresh = ({
  onRefresh,
  disabled,
  placement,
}: UsePullToRefreshProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [phase, setPhaseState] = useState<PullToRefreshPhase>('idle');
  // 이벤트가 렌더링보다 빠르게 이어지므로 판단은 ref로, 화면은 state로 한다.
  const phaseRef = useRef<PullToRefreshPhase>('idle');
  const originRef = useRef<PullOrigin | null>(null);
  const pullStartYRef = useRef(0);
  const isScrollingToTopRef = useRef(false);

  const setPhase = (next: PullToRefreshPhase): void => {
    phaseRef.current = next;
    // 목록 이동은 이 속성으로 정해지므로 렌더링을 기다리지 않고 바로 쓴다.
    if (rootRef.current) rootRef.current.dataset.ptrPhase = next;
    setPhaseState(next);
  };

  // 당긴 거리는 프레임마다 바뀌므로 React 상태 대신 CSS 변수로 전달한다.
  const setDisplacement = (displacement: number): void => {
    const root = rootRef.current;
    if (!root) return;

    root.style.setProperty('--ptr-displacement', `${displacement}px`);
    root.style.setProperty(
      '--ptr-progress',
      String(Math.min(displacement / PULL_TO_REFRESH_THRESHOLD, 1)),
    );
  };

  const settle = (): void => {
    setPhase('idle');
    setDisplacement(0);
  };

  const start = (y: number, target: EventTarget, root: Element): void => {
    if (!(target instanceof Element)) return;

    originRef.current = { y, scroller: findScroller(target, root) };
  };

  const move = (y: number): void => {
    if (disabled) return;

    const current = phaseRef.current;
    if (current === 'loading') return;

    if (current === 'idle') {
      const origin = originRef.current;
      if (!origin || origin.scroller.scrollTop > 0 || y <= origin.y) return;

      pullStartYRef.current = y;
      setPhase('pulling');
      return;
    }

    const displacement = (y - pullStartYRef.current) * PULL_RESISTANCE;

    // 시작점보다 위로 올라가면 시작점을 손가락에 맞춰, 다시 내릴 때 바로 반응하게 한다.
    if (displacement <= 0) {
      pullStartYRef.current = y;
      setDisplacement(0);
      setPhase('pulling');
      return;
    }

    setDisplacement(displacement);
    setPhase(displacement > PULL_TO_REFRESH_THRESHOLD ? 'ready' : 'pulling');
  };

  const end = (): boolean => {
    originRef.current = null;

    const current = phaseRef.current;
    if (current === 'ready' && !disabled) {
      setPhase('loading');
      setDisplacement(PULL_TO_REFRESH_THRESHOLD);
      // 실패해도 로딩에 멈추지 않도록 성공과 실패 모두 정리한다.
      onRefresh().then(settle, settle);
      return true;
    }

    if (current === 'pulling' || current === 'ready') {
      settle();
      return true;
    }

    return false;
  };

  // 하단 탭을 다시 누른 것처럼 바깥에서 시작한다. 맨 위로 올리면서 당겨서 놓은 것과 같은 새로고침을 한다.
  // 맨 위에 도착한 뒤에 목록을 밀어내야 스크롤과 밀어내기가 겹쳐 튕기지 않는다.
  const scrollToTopAndRefresh = (): void => {
    const root = rootRef.current;
    if (!root || disabled || isScrollingToTopRef.current) return;
    if (phaseRef.current !== 'idle') return;

    const startRefresh = (): void => {
      isScrollingToTopRef.current = false;
      // 기다리는 동안 화면을 떠났거나 사용자가 직접 당기기 시작했으면 시작하지 않는다.
      if (!root.isConnected || phaseRef.current !== 'idle') return;

      setPhase('loading');
      setDisplacement(PULL_TO_REFRESH_THRESHOLD);
      const minimumDisplay = new Promise<void>((resolve): void => {
        setTimeout(resolve, MINIMUM_TAP_REFRESH_MS);
      });
      void Promise.allSettled([onRefresh(), minimumDisplay]).then(settle);
    };

    const scroller =
      placement === 'around-scroller'
        ? findInnerScroller(root)
        : root.parentElement && findScroller(root.parentElement, root);
    if (!scroller || scroller.scrollTop <= 0) {
      startRefresh();
      return;
    }

    isScrollingToTopRef.current = true;
    scroller.scrollTo({ top: 0, behavior: 'smooth' });
    const deadline = performance.now() + SCROLL_TO_TOP_TIMEOUT_MS;
    const waitForTop = (): void => {
      if (scroller.scrollTop <= 0 || performance.now() >= deadline) {
        startRefresh();
        return;
      }
      requestAnimationFrame(waitForTop);
    };
    requestAnimationFrame(waitForTop);
  };

  const cancel = (): void => {
    originRef.current = null;

    const current = phaseRef.current;
    if (current === 'pulling' || current === 'ready') settle();
  };

  // 당기는 중에 비활성화되면 새로고침 없이 되돌린다.
  useEffect(() => {
    if (!disabled) return;

    const current = phaseRef.current;
    if (current === 'pulling' || current === 'ready') {
      phaseRef.current = 'idle';
      if (rootRef.current) rootRef.current.dataset.ptrPhase = 'idle';
      setPhaseState('idle');
      rootRef.current?.style.setProperty('--ptr-displacement', '0px');
      rootRef.current?.style.setProperty('--ptr-progress', '0');
    }
  }, [disabled]);

  // 마우스로 당긴 뒤 놓으면 같은 요소에 click이 이어지므로, 그 click 한 번은 무시한다.
  const ignoreNextClick = (): void => {
    const root = rootRef.current;
    if (!root) return;

    const preventClick = (event: MouseEvent): void => {
      event.preventDefault();
      event.stopPropagation();
    };
    root.addEventListener('click', preventClick, { capture: true, once: true });
    setTimeout((): void => {
      root.removeEventListener('click', preventClick, { capture: true });
    }, 0);
  };

  // 손가락은 터치 이벤트로, 마우스와 펜은 포인터 이벤트로 받는다. 터치에서 함께 오는 포인터 이벤트는 무시한다.
  const handlers = {
    onTouchStart: (event: TouchEvent<HTMLDivElement>): void => {
      if (event.touches.length !== 1) return;
      start(event.touches[0].clientY, event.target, event.currentTarget);
    },
    onTouchMove: (event: TouchEvent<HTMLDivElement>): void => {
      if (event.touches.length !== 1) return;
      move(event.touches[0].clientY);
    },
    onTouchEnd: (): void => {
      end();
    },
    onTouchCancel: cancel,
    onPointerDown: (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType === 'touch' || event.button !== 0) return;
      start(event.clientY, event.target, event.currentTarget);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType === 'touch' || event.buttons !== 1) return;
      move(event.clientY);
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType === 'touch') return;
      if (end()) ignoreNextClick();
    },
    onPointerCancel: (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType === 'touch') return;
      cancel();
    },
  };

  return { rootRef, phase, handlers, scrollToTopAndRefresh };
};

export default usePullToRefresh;
