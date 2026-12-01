/** @jest-environment node */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { setAccessToken } from '../../shared/auth';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications';

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage',
);
const mockFetch = jest.fn<typeof fetch>();

const forbidden = (code: string): Response =>
  Response.json(
    {
      type: 'urn:harudle:problem',
      title: code,
      status: 403,
      detail: '알림을 읽음으로 표시하지 못했어요.',
      instance: '/api/v1/notifications',
      code,
    },
    { status: 403 },
  );

beforeEach((): void => {
  setAccessToken(null);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (): string => 'true' },
  });
  globalThis.fetch = mockFetch.mockReset();
});

afterEach((): void => {
  setAccessToken(null);
  globalThis.fetch = originalFetch;
  if (originalStorage)
    Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

describe.each([
  {
    name: '단건 읽기',
    send: (): Promise<void> => markNotificationRead('id/1'),
    url: '/api/v1/notifications/id%2F1',
    body: '{"read":true}',
    mediaType: 'application/json',
  },
  {
    name: '전체 읽기',
    send: markAllNotificationsRead,
    url: '/api/v1/notifications/read-all',
    body: undefined,
    mediaType: null,
  },
])('$name', ({ send, url, body, mediaType }): void => {
  it.each([null, 'expired'])(
    '액세스 토큰 %s 복원 중 CSRF 쿠키가 교체되어도 한 번만 저장한다',
    async (token): Promise<void> => {
      setAccessToken(token);
      let csrfIssues = 0;
      let csrfRejections = 0;
      let stored = 0;
      mockFetch.mockImplementation(async (info, init): Promise<Response> => {
        const headers = new Headers(init?.headers);
        if (info === '/api/v1/auth/csrf')
          return Response.json({ token: `csrf-${++csrfIssues}` });
        if (info === '/api/v1/auth/refresh') {
          expect(headers.get('X-XSRF-TOKEN')).toBe(`csrf-${csrfIssues}`);
          return Response.json({
            accessToken: 'restored',
            tokenType: 'Bearer',
            expiresIn: 1800,
          });
        }
        expect(info).toBe(url);
        expect(init?.method).toBe('PATCH');
        expect(init?.body).toBe(body);
        expect(headers.get('Content-Type')).toBe(mediaType);
        if (headers.get('Authorization') === 'Bearer expired')
          return new Response(null, { status: 401 });
        expect(headers.get('Authorization')).toBe('Bearer restored');
        if (headers.get('X-XSRF-TOKEN') !== `csrf-${csrfIssues}`) {
          csrfRejections += 1;
          return forbidden('INVALID_CSRF_TOKEN');
        }
        stored += 1;
        return new Response(null, { status: 204 });
      });

      await send();

      expect(csrfIssues).toBe(3);
      expect(csrfRejections).toBe(1);
      expect(stored).toBe(1);
    },
  );
});

it.each([
  { code: 'FORBIDDEN', attempts: 1 },
  { code: 'INVALID_CSRF_TOKEN', attempts: 2 },
])(
  '$code 응답에 대한 읽음 요청을 $attempts회로 제한한다',
  async ({ code, attempts }): Promise<void> => {
    setAccessToken('valid');
    mockFetch.mockImplementation(async (info): Promise<Response> =>
      info === '/api/v1/auth/csrf'
        ? Response.json({ token: 'csrf' })
        : forbidden(code),
    );

    await expect(markAllNotificationsRead()).rejects.toMatchObject({
      problem: { code },
    });

    expect(
      mockFetch.mock.calls.filter(
        ([url]): boolean => url === '/api/v1/notifications/read-all',
      ),
    ).toHaveLength(attempts);
  },
);
