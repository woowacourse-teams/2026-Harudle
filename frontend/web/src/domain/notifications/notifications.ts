import { API_BASE_URL, isProblemDetails, RequestError } from '../../shared/api';
import { authFetch, requestCsrfToken } from '../../shared/auth';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { isNonNegativeInteger, isRecord } from '../../shared/utils';

type NotificationType = 'LIKE' | 'COMMENT';

interface NotificationActor {
  readonly id: string;
  readonly nickname: string;
  readonly profileImageUrl: string;
  readonly profileImageUrlExpiresAt: string | null;
}

export interface Notification {
  readonly id: string;
  readonly type: NotificationType;
  readonly feedId: string;
  readonly actor: NotificationActor | null;
  readonly message: string;
  readonly createdAt: string;
  readonly read: boolean;
}

export interface NotificationsResponse {
  readonly items: readonly Notification[];
  readonly nextCursor: string | null;
  readonly hasNext: boolean;
  readonly unreadCount: number;
}

interface NotificationsRequest {
  readonly size?: number;
  readonly cursor?: string;
}

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

const isActor = (value: unknown): value is NotificationActor =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.nickname === 'string' &&
  typeof value.profileImageUrl === 'string' &&
  (value.profileImageUrlExpiresAt === null ||
    isDate(value.profileImageUrlExpiresAt));

const isNotification = (value: unknown): value is Notification =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  (value.type === 'LIKE' || value.type === 'COMMENT') &&
  typeof value.feedId === 'string' &&
  (value.actor === null || isActor(value.actor)) &&
  typeof value.message === 'string' &&
  isDate(value.createdAt) &&
  typeof value.read === 'boolean';

export const isNotificationsResponse = (
  value: unknown,
): value is NotificationsResponse =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.every(isNotification) &&
  typeof value.hasNext === 'boolean' &&
  (value.hasNext
    ? typeof value.nextCursor === 'string' && value.nextCursor.length > 0
    : value.nextCursor === null) &&
  typeof value.unreadCount === 'number' &&
  isNonNegativeInteger(value.unreadCount);

const throwResponseError = async (
  response: Response,
  fallback: string,
): Promise<never> => {
  const data: unknown = await response.json().catch((): null => null);
  if (isProblemDetails(data)) throw new RequestError(data);
  throw new Error(fallback);
};

export const getNotifications = async ({
  size = 20,
  cursor,
}: NotificationsRequest = {}): Promise<NotificationsResponse> => {
  const params = new URLSearchParams({ size: String(size) });
  if (cursor !== undefined) params.set('cursor', cursor);
  const response = await authFetch(`${API_BASE_URL}/notifications?${params}`);
  if (!response.ok)
    return throwResponseError(
      response,
      ERROR_MESSAGES.NOTIFICATIONS_FETCH_FAILED,
    );
  const data: unknown = await response.json();
  if (!isNotificationsResponse(data))
    throw new Error(ERROR_MESSAGES.INVALID_NOTIFICATIONS_RESPONSE);
  return data;
};

const patchNotificationRead = async (
  path: string,
  body?: string,
): Promise<void> => {
  const send = async (): Promise<Response> => {
    const csrfToken = await requestCsrfToken();
    const headers = new Headers({ 'X-XSRF-TOKEN': csrfToken });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    return authFetch(`${API_BASE_URL}/notifications/${path}`, {
      method: 'PATCH',
      headers,
      body,
    });
  };

  let response = await send();
  if (response.status === 403) {
    const error: unknown = await response.json().catch((): null => null);
    if (!isProblemDetails(error))
      throw new Error(ERROR_MESSAGES.NOTIFICATION_READ_FAILED);
    if (error.status !== 403 || error.code !== 'INVALID_CSRF_TOKEN')
      throw new RequestError(error);
    // 인증 갱신 중 CSRF 쿠키가 바뀌어 쓰기 전에 거절된 요청만 한 번 재시도한다.
    response = await send();
  }
  if (response.status !== 204)
    return throwResponseError(
      response,
      ERROR_MESSAGES.NOTIFICATION_READ_FAILED,
    );
};

export const markNotificationRead = (id: string): Promise<void> =>
  patchNotificationRead(encodeURIComponent(id), JSON.stringify({ read: true }));

export const markAllNotificationsRead = (): Promise<void> =>
  patchNotificationRead('read-all');
