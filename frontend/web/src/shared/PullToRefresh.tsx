import { css, keyframes } from '@emotion/react';
import { useImperativeHandle, type ReactNode, type Ref } from 'react';
import { theme } from '../styles/theme';
import usePullToRefresh, {
  PULL_TO_REFRESH_THRESHOLD,
  type PullToRefreshPlacement,
} from './usePullToRefresh';
import VisuallyHidden from './VisuallyHidden';

const SPOKE_COUNT = 8;
const SPOKES = Array.from({ length: SPOKE_COUNT }, (_, index): number => index);

export interface PullToRefreshHandle {
  readonly scrollToTopAndRefresh: () => void;
}

interface PullToRefreshProps {
  readonly ref?: Ref<PullToRefreshHandle>;
  readonly onRefresh: () => Promise<void>;
  readonly disabled?: boolean;
  readonly placement?: PullToRefreshPlacement;
  readonly loadingLabel: string;
  readonly children: ReactNode;
}

const PullToRefresh = ({
  ref,
  onRefresh,
  disabled = false,
  placement = 'around-scroller',
  loadingLabel,
  children,
}: PullToRefreshProps) => {
  const { rootRef, phase, handlers, scrollToTopAndRefresh } = usePullToRefresh({
    onRefresh,
    disabled,
    placement,
  });
  useImperativeHandle(
    ref,
    (): PullToRefreshHandle => ({ scrollToTopAndRefresh }),
    [scrollToTopAndRefresh],
  );

  return (
    <div
      ref={rootRef}
      css={[rootStyle, placement === 'inside-scroller' && insideScrollerStyle]}
      data-ptr-phase={phase}
      {...handlers}
    >
      <div css={indicatorStyle} data-ptr-indicator aria-hidden="true">
        <span css={spinnerStyle}>
          {SPOKES.map((index) => (
            <span
              key={index}
              css={[
                spokeStyle(index),
                phase === 'loading'
                  ? spinningSpokeStyle(index)
                  : pulledSpokeStyle(index),
              ]}
            />
          ))}
        </span>
      </div>
      <div role="status">
        {phase === 'loading' && <VisuallyHidden>{loadingLabel}</VisuallyHidden>}
      </div>
      <div css={contentStyle} data-ptr-content>
        {children}
      </div>
    </div>
  );
};

export default PullToRefresh;

// 막대가 차례로 흐려지며 도는 것처럼 보이게 한다.
const fade = keyframes`
  from {
    opacity: 1;
  }
  to {
    opacity: 0.2;
  }
`;

const rootStyle = css`
  --ptr-displacement: 0px;
  --ptr-progress: 0;

  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  // 아래로 밀린 목록이 하단 탭을 덮지 않게 세로만 자르고, 가로는 목록의 바깥 여백을 그대로 보여준다.
  overflow-x: visible;
  overflow-y: clip;

  // 이동과 애니메이션은 훅이 DOM에 바로 쓰는 단계 속성으로 정한다.
  // React 렌더링을 기다리면 화면이 무거울 때 인디케이터만 먼저 움직여 목록을 가린다.
  // 멈춰 있을 때 transform을 남기면 고정 위치 자식의 기준이 바뀌므로 움직일 때만 적용한다.
  &:not([data-ptr-phase='idle']) > [data-ptr-content] {
    transform: translateY(var(--ptr-displacement));
  }

  // 손을 뗀 뒤에는 인디케이터와 목록이 같은 속도로 함께 움직인다.
  &[data-ptr-phase='idle'] > :is([data-ptr-indicator], [data-ptr-content]),
  &[data-ptr-phase='loading'] > :is([data-ptr-indicator], [data-ptr-content]) {
    transition: transform 0.3s;
  }
`;

const insideScrollerStyle = css`
  flex: 1 0 auto;
  min-height: 100%;
`;

const indicatorStyle = css`
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: ${PULL_TO_REFRESH_THRESHOLD}px;
  transform: translateY(calc(var(--ptr-displacement) - 100%));
  pointer-events: none;
`;

const spinnerStyle = css`
  position: relative;
  width: 28px;
  height: 28px;
`;

const spokeStyle = (index: number) => css`
  position: absolute;
  top: 0;
  left: calc(50% - 1.5px);
  width: 3px;
  height: 8px;
  border-radius: 1.5px;
  background-color: ${theme.colors.background.brandSolid};
  transform: rotate(${(360 / SPOKE_COUNT) * index}deg);
  transform-origin: 50% 14px;
`;

// 당긴 만큼 막대를 하나씩 채운다.
const pulledSpokeStyle = (index: number) => css`
  opacity: clamp(0, calc(var(--ptr-progress) * ${SPOKE_COUNT} - ${index}), 1);
`;

const spinningSpokeStyle = (index: number) => css`
  animation: ${fade} 0.8s linear infinite;
  animation-delay: ${(index - SPOKE_COUNT) * 0.1}s;
`;

const contentStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
`;
