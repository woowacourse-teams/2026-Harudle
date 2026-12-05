import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, cleanup, render } from '@testing-library/react';
import NativeFollowNotification from './NativeFollowNotification';

const mockViewer = jest.fn<(signal: AbortSignal) => Promise<{ id: string }>>();
let mockNavigate = jest.fn();
const mockPostMessage = jest.fn<(message: string) => void>();
jest.mock('react-router', () => ({ useNavigate: () => mockNavigate }));
jest.mock('../user/profile', () => ({
  getProfileViewer: (signal: AbortSignal) => mockViewer(signal),
}));

const notification = {
  eventId: '00000000-0000-4000-8000-000000000001',
  actorUserId: '00000000-0000-4000-8000-000000000002',
  recipientUserId: '00000000-0000-4000-8000-000000000003',
};
const emit = (
  payload: unknown = notification,
  type = 'push.followOpened',
): void => {
  window.dispatchEvent(
    new CustomEvent('harudle:message', { detail: { type, payload } }),
  );
};
const expectAcknowledged = (eventId: string): void => {
  expect(mockPostMessage).toHaveBeenCalledWith(
    JSON.stringify({ type: 'push.followHandled', eventId }),
  );
};

beforeEach((): void => {
  mockNavigate = jest.fn();
  localStorage.setItem('harudle.has-completed-oauth', 'true');
  mockViewer
    .mockReset()
    .mockResolvedValue({ id: notification.recipientUserId });
  Object.defineProperties(window, {
    isHarudleApp: { configurable: true, value: true },
    ReactNativeWebView: {
      configurable: true,
      value: { postMessage: mockPostMessage },
    },
  });
});

afterEach((): void => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, 'isHarudleApp');
  Reflect.deleteProperty(window, 'ReactNativeWebView');
});

it('웹 준비를 알리고 수신자가 로그인했으면 기존 프로필을 한 번만 연다', async (): Promise<void> => {
  Reflect.deleteProperty(window, 'isHarudleApp');
  render(<NativeFollowNotification />);
  expect(mockPostMessage).toHaveBeenCalledWith(
    JSON.stringify({ type: 'push.followReady' }),
  );
  await act(async (): Promise<void> => {
    emit();
    emit();
  });
  await act(async (): Promise<void> => emit());
  expect(mockViewer).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith(
    `/users/${notification.actorUserId}`,
    { state: { fromApp: true } },
  );
  expectAcknowledged(notification.eventId);
});

it('다른 회원으로 로그인한 기기에서는 알림을 처리하고 이전 계정의 경로를 열지 않는다', async (): Promise<void> => {
  mockViewer.mockResolvedValue({ id: notification.actorUserId });
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => emit());

  expect(mockViewer).toHaveBeenCalledTimes(1);
  expect(mockNavigate).not.toHaveBeenCalled();
  expectAcknowledged(notification.eventId);
});

it('로그아웃한 상태에서는 세션 조회 없이 알림을 처리하고 현재 화면을 유지한다', async (): Promise<void> => {
  localStorage.removeItem('harudle.has-completed-oauth');
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => emit());

  expect(mockViewer).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  expectAcknowledged(notification.eventId);
});

it('로그인 회원을 확인할 수 없으면 프로필로 이동하지 않는다', async (): Promise<void> => {
  mockViewer.mockRejectedValue(new Error('profile request failed'));
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => emit());

  expect(mockNavigate).not.toHaveBeenCalled();
  expectAcknowledged(notification.eventId);
});

it('알 수 없는 이벤트와 경로로 쓸 수 있는 문자열을 무시한다', async (): Promise<void> => {
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => {
    emit(notification, 'push.registrationResult');
    emit({ ...notification, actorUserId: 'https://invalid.example/path' });
    emit({ ...notification, recipientUserId: notification.actorUserId });
  });

  expect(mockViewer).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('나중에 누른 알림이 먼저 눌렀던 알림의 지연된 응답으로 바뀌지 않는다', async (): Promise<void> => {
  let finishFirstLookup: ((result: { id: string }) => void) | undefined;
  mockViewer.mockImplementationOnce(
    () =>
      new Promise((resolve): void => {
        finishFirstLookup = resolve;
      }),
  );
  const latest = {
    ...notification,
    eventId: '00000000-0000-4000-8000-000000000004',
    actorUserId: '00000000-0000-4000-8000-000000000005',
  };
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => {
    emit();
    emit(latest);
    finishFirstLookup?.({ id: notification.recipientUserId });
  });

  expect(mockViewer.mock.calls[0][0].aborted).toBe(true);
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith(`/users/${latest.actorUserId}`, {
    state: { fromApp: true },
  });
  expectAcknowledged(latest.eventId);
});

it('일반 웹에서는 모바일 브리지의 알림을 받아도 화면을 이동하지 않는다', async (): Promise<void> => {
  Reflect.deleteProperty(window, 'ReactNativeWebView');
  render(<NativeFollowNotification />);

  await act(async (): Promise<void> => emit());

  expect(mockPostMessage).not.toHaveBeenCalled();
  expect(mockViewer).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('페이지를 이동하는 동안에도 확인 중인 알림을 다시 조회하지 않는다', async (): Promise<void> => {
  let finishLookup: ((result: { id: string }) => void) | undefined;
  mockViewer.mockImplementationOnce(
    () =>
      new Promise((resolve): void => {
        finishLookup = resolve;
      }),
  );
  const { rerender } = render(<NativeFollowNotification />);
  await act(async (): Promise<void> => emit());

  const previousNavigate = mockNavigate;
  mockNavigate = jest.fn();
  rerender(<NativeFollowNotification />);
  await act(async (): Promise<void> => {
    finishLookup?.({ id: notification.recipientUserId });
  });

  expect(mockViewer).toHaveBeenCalledTimes(1);
  expect(previousNavigate).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith(
    `/users/${notification.actorUserId}`,
    {
      state: { fromApp: true },
    },
  );
  expectAcknowledged(notification.eventId);
});
