import { afterEach, expect, it, jest } from '@jest/globals';
import { act, cleanup, render } from '@testing-library/react';
import NativeFeedNotification from './NativeFeedNotification';

const mockNavigate = jest.fn();
jest.mock('react-router', () => ({
  matchPath: () => null,
  useLocation: () => ({ pathname: '/', state: null }),
  useNavigate: () => mockNavigate,
}));

const notification = {
  feedId: '00000000-0000-4000-8000-000000000001',
  eventId: '00000000-0000-4000-8000-000000000002',
};

const emit = (payload: unknown): void => {
  window.dispatchEvent(
    new CustomEvent('harudle:message', {
      detail: { type: 'push.feedOpened', payload },
    }),
  );
};

afterEach((): void => {
  cleanup();
  mockNavigate.mockClear();
  Reflect.deleteProperty(window, 'ReactNativeWebView');
});

it('유효한 피드 알림을 한 번 열고 중복 전달을 확인하며 잘못된 경로를 무시한다', (): void => {
  const postMessage = jest.fn<(message: string) => void>();
  Object.defineProperty(window, 'ReactNativeWebView', {
    configurable: true,
    value: { postMessage },
  });
  render(<NativeFeedNotification />);
  expect(postMessage).toHaveBeenCalledWith(
    JSON.stringify({ type: 'push.feedReady' }),
  );

  act((): void => emit({ ...notification, feedId: '../../setting' }));
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(postMessage).toHaveBeenCalledTimes(1);

  act((): void => emit(notification));
  act((): void => emit(notification));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith(`/feeds/${notification.feedId}`, {
    replace: false,
    state: { fromApp: true, feedPushEventId: notification.eventId },
  });
  const handled = JSON.stringify({
    type: 'push.feedHandled',
    eventId: notification.eventId,
  });
  expect(postMessage.mock.calls).toEqual([
    [JSON.stringify({ type: 'push.feedReady' })],
    [handled],
    [handled],
  ]);
});
