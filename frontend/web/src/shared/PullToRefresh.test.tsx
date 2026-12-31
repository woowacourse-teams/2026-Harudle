import { describe, expect, it, jest } from '@jest/globals';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createRef } from 'react';
import PullToRefresh, { type PullToRefreshHandle } from './PullToRefresh';

// JSDOM에는 PointerEvent가 없어 좌표와 버튼이 전달되지 않으므로 MouseEvent로 대신한다.
window.PointerEvent ??= MouseEvent as typeof PointerEvent;

const LOADING_LABEL = '새로고침하는 중';

const renderPullToRefresh = (
  onRefresh: () => Promise<void>,
  options: { disabled?: boolean; onContentClick?: () => void } = {},
) => {
  render(
    <PullToRefresh
      onRefresh={onRefresh}
      disabled={options.disabled}
      loadingLabel={LOADING_LABEL}
    >
      <button type="button" onClick={options.onContentClick}>
        콘텐츠
      </button>
    </PullToRefresh>,
  );

  return screen.getByRole('button', { name: '콘텐츠' });
};

// 손가락(마우스)을 내려 시작점에서 distance만큼 아래로 끌고 놓는다.
const pull = (target: Element, distance: number): void => {
  fireEvent.pointerDown(target, { button: 0, clientY: 0 });
  fireEvent.pointerMove(target, { buttons: 1, clientY: 1 });
  fireEvent.pointerMove(target, { buttons: 1, clientY: 1 + distance });
  fireEvent.pointerUp(target);
};

const PAST_THRESHOLD = 200;
const BELOW_THRESHOLD = 80;

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej): void => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

describe('당겨서 새로고침', (): void => {
  it('임계값을 넘겨 놓으면 한 번 새로고침하고 끝날 때까지 진행 중임을 알린다', async (): Promise<void> => {
    const request = deferred();
    const onRefresh = jest.fn((): Promise<void> => request.promise);
    const content = renderPullToRefresh(onRefresh);

    pull(content, PAST_THRESHOLD);

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(LOADING_LABEL);

    await act(async (): Promise<void> => {
      request.resolve();
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('손가락으로 당겨도 같은 기준으로 새로고침한다', (): void => {
    const onRefresh = jest.fn(async (): Promise<void> => {});
    const content = renderPullToRefresh(onRefresh);

    fireEvent.touchStart(content, { touches: [{ clientY: 0 }] });
    fireEvent.touchMove(content, { touches: [{ clientY: 1 }] });
    fireEvent.touchMove(content, {
      touches: [{ clientY: 1 + BELOW_THRESHOLD }],
    });
    fireEvent.touchEnd(content, { touches: [] });
    expect(onRefresh).not.toHaveBeenCalled();

    fireEvent.touchStart(content, { touches: [{ clientY: 0 }] });
    fireEvent.touchMove(content, { touches: [{ clientY: 1 }] });
    fireEvent.touchMove(content, {
      touches: [{ clientY: 1 + PAST_THRESHOLD }],
    });
    fireEvent.touchEnd(content, { touches: [] });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('임계값 전에 놓으면 새로고침하지 않는다', (): void => {
    const onRefresh = jest.fn(async (): Promise<void> => {});
    const content = renderPullToRefresh(onRefresh);

    pull(content, BELOW_THRESHOLD);

    expect(onRefresh).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('새로고침 중에 다시 당겨도 요청을 겹쳐 보내지 않는다', async (): Promise<void> => {
    const request = deferred();
    const onRefresh = jest.fn((): Promise<void> => request.promise);
    const content = renderPullToRefresh(onRefresh);

    pull(content, PAST_THRESHOLD);
    pull(content, PAST_THRESHOLD);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    await act(async (): Promise<void> => {
      request.resolve();
    });
    pull(content, PAST_THRESHOLD);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('새로고침이 실패해도 진행 중 상태에 멈추지 않고 다시 당길 수 있다', async (): Promise<void> => {
    const request = deferred();
    const onRefresh = jest
      .fn((): Promise<void> => request.promise)
      .mockImplementationOnce((): Promise<void> => request.promise)
      .mockImplementationOnce(async (): Promise<void> => {});
    const content = renderPullToRefresh(onRefresh);

    pull(content, PAST_THRESHOLD);
    await act(async (): Promise<void> => {
      request.reject(new Error('실패'));
    });

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    pull(content, PAST_THRESHOLD);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('비활성화되어 있으면 당겨도 새로고침하지 않는다', (): void => {
    const onRefresh = jest.fn(async (): Promise<void> => {});
    const content = renderPullToRefresh(onRefresh, { disabled: true });

    pull(content, PAST_THRESHOLD);

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('안쪽 목록이 맨 위가 아니면 당기기를 시작하지 않는다', (): void => {
    const onRefresh = jest.fn(async (): Promise<void> => {});
    render(
      <PullToRefresh onRefresh={onRefresh} loadingLabel={LOADING_LABEL}>
        <ul aria-label="목록" style={{ overflowY: 'auto' }}>
          <li>항목</li>
        </ul>
      </PullToRefresh>,
    );
    const list = screen.getByRole('list', { name: '목록' });
    Object.defineProperties(list, {
      scrollHeight: { value: 1000 },
      clientHeight: { value: 500 },
    });
    list.scrollTop = 100;

    pull(screen.getByText('항목'), PAST_THRESHOLD);
    expect(onRefresh).not.toHaveBeenCalled();

    list.scrollTop = 0;
    pull(screen.getByText('항목'), PAST_THRESHOLD);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('당긴 뒤 놓을 때 이어지는 클릭은 무시하고, 일반 클릭은 그대로 전달한다', async (): Promise<void> => {
    const onContentClick = jest.fn();
    const content = renderPullToRefresh(async (): Promise<void> => {}, {
      onContentClick,
    });

    pull(content, BELOW_THRESHOLD);
    fireEvent.click(content);
    expect(onContentClick).not.toHaveBeenCalled();

    await act(async (): Promise<void> => {
      await new Promise((resolve): void => {
        setTimeout(resolve, 0);
      });
    });
    fireEvent.click(content);
    expect(onContentClick).toHaveBeenCalledTimes(1);
  });

  describe('바깥에서 맨 위로 올리며 새로고침', (): void => {
    const renderWithHandle = (
      onRefresh: () => Promise<void>,
      { disabled = false, scrollTop = 0 } = {},
    ) => {
      const ref = createRef<PullToRefreshHandle>();
      render(
        <PullToRefresh
          ref={ref}
          onRefresh={onRefresh}
          disabled={disabled}
          loadingLabel={LOADING_LABEL}
        >
          <ul aria-label="목록" style={{ overflowY: 'auto' }}>
            <li>항목</li>
          </ul>
        </PullToRefresh>,
      );
      const list = screen.getByRole('list', { name: '목록' });
      Object.defineProperties(list, {
        scrollHeight: { value: 1000 },
        clientHeight: { value: 500 },
      });
      list.scrollTop = scrollTop;
      // 부드러운 스크롤이 끝나 맨 위에 도착한 것처럼 바꾼다.
      const scrollTo = jest.fn<(options?: ScrollToOptions) => void>(
        (): void => {
          setTimeout((): void => {
            list.scrollTop = 0;
          }, 50);
        },
      );
      list.scrollTo = scrollTo as typeof list.scrollTo;

      return { ref, scrollTo };
    };

    it('맨 위로 올라간 뒤에 새로고침을 시작하고, 응답이 빨라도 잠시 진행 중임을 보여 준다', async (): Promise<void> => {
      const onRefresh = jest.fn(async (): Promise<void> => {});
      const { ref, scrollTo } = renderWithHandle(onRefresh, {
        scrollTop: 300,
      });

      act((): void => {
        ref.current?.scrollToTopAndRefresh();
      });

      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(onRefresh).not.toHaveBeenCalled();
      await waitFor((): void => {
        expect(onRefresh).toHaveBeenCalledTimes(1);
      });
      expect(screen.getByRole('status')).toHaveTextContent(LOADING_LABEL);
      await waitFor((): void => {
        expect(screen.getByRole('status')).toBeEmptyDOMElement();
      });
    });

    it('이미 맨 위면 바로 새로고침한다', (): void => {
      const onRefresh = jest.fn(
        (): Promise<void> => new Promise((): void => {}),
      );
      const { ref, scrollTo } = renderWithHandle(onRefresh);

      act((): void => {
        ref.current?.scrollToTopAndRefresh();
      });

      expect(scrollTo).not.toHaveBeenCalled();
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('status')).toHaveTextContent(LOADING_LABEL);
    });

    it('올라가는 중이나 새로고침 중에 다시 불러도 겹쳐 시작하지 않는다', async (): Promise<void> => {
      const onRefresh = jest.fn(
        (): Promise<void> => new Promise((): void => {}),
      );
      const { ref } = renderWithHandle(onRefresh, { scrollTop: 300 });

      act((): void => {
        ref.current?.scrollToTopAndRefresh();
        ref.current?.scrollToTopAndRefresh();
      });
      await waitFor((): void => {
        expect(onRefresh).toHaveBeenCalledTimes(1);
      });
      act((): void => {
        ref.current?.scrollToTopAndRefresh();
      });
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it('비활성화되어 있으면 새로고침하지 않는다', (): void => {
      const onRefresh = jest.fn(async (): Promise<void> => {});
      const { ref } = renderWithHandle(onRefresh, { disabled: true });
      act((): void => {
        ref.current?.scrollToTopAndRefresh();
      });
      expect(onRefresh).not.toHaveBeenCalled();
    });
  });
});
