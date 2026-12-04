import { http, HttpResponse } from 'msw';
import { getMockCurrentUserProfile } from './handlers';
import { getMockFeedAuthor } from './feedHandlers';
import { isMockAuthorBlocked } from './blockMockState';

const FOLLOW_KEY = 'harudle.mock-following';
const BASE_PATH = '/api/v1/users/:userId';

const readFollowing = (): string[] => {
  try {
    const data: unknown = JSON.parse(
      sessionStorage.getItem(FOLLOW_KEY) ?? '[]',
    );
    if (
      Array.isArray(data) &&
      data.every((id: unknown): id is string => typeof id === 'string')
    )
      return data;
  } catch {
    // 저장된 mock 상태가 없으면 관계가 없는 상태로 시작한다.
  }
  return [];
};

const profile = (request: Request, userId: string) => {
  if (isMockAuthorBlocked(request, userId)) return undefined;
  const me = getMockCurrentUserProfile();
  const member = userId === me.id ? me : getMockFeedAuthor(userId);
  if (!member) return undefined;
  return {
    ...member,
    profileImageUrlExpiresAt: null,
    isFollowing: readFollowing().includes(userId),
  };
};

const failure = (request: Request, status: number, code: string): Response =>
  HttpResponse.json(
    {
      type: `urn:harudle:problem:${code}`,
      title: code,
      status,
      detail: code,
      code,
      instance: new URL(request.url).pathname,
    },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

const isLoggedIn = (request: Request): boolean =>
  request.headers.get('Authorization') === 'Bearer mock-access-token';

const changeFollowing = (
  request: Request,
  userId: string,
  following: boolean,
): Response => {
  if (!isLoggedIn(request)) return failure(request, 401, 'UNAUTHORIZED');
  if (userId === getMockCurrentUserProfile().id)
    return failure(request, 400, 'INVALID_FOLLOW');
  if (following && !profile(request, userId))
    return failure(request, 404, 'FOLLOW_TARGET_NOT_FOUND');
  const ids = new Set(readFollowing());
  if (following) ids.add(userId);
  else ids.delete(userId);
  sessionStorage.setItem(FOLLOW_KEY, JSON.stringify([...ids]));
  return new HttpResponse(null, { status: 204 });
};

export const profileHandlers = [
  http.get(`${BASE_PATH}/profile`, ({ request, params }): Response => {
    if (!isLoggedIn(request)) return failure(request, 401, 'UNAUTHORIZED');
    const userId = String(params.userId);
    const target = profile(request, userId);
    if (!target) return failure(request, 404, 'FOLLOW_TARGET_NOT_FOUND');
    const me = getMockCurrentUserProfile();
    return HttpResponse.json({
      ...target,
      followerCount: target.isFollowing ? 1 : 0,
      followingCount:
        userId === me.id
          ? readFollowing().filter((id): boolean =>
              Boolean(profile(request, id)),
            ).length
          : 0,
    });
  }),
  http.get(`${BASE_PATH}/followers`, ({ request, params }): Response => {
    if (!isLoggedIn(request)) return failure(request, 401, 'UNAUTHORIZED');
    const target = profile(request, String(params.userId));
    if (!target) return failure(request, 404, 'FOLLOW_TARGET_NOT_FOUND');
    const me = profile(request, getMockCurrentUserProfile().id);
    return HttpResponse.json({
      items: target.isFollowing && me ? [me] : [],
      nextCursor: null,
      hasNext: false,
    });
  }),
  http.get(`${BASE_PATH}/following`, ({ request, params }): Response => {
    if (!isLoggedIn(request)) return failure(request, 401, 'UNAUTHORIZED');
    const userId = String(params.userId);
    if (!profile(request, userId))
      return failure(request, 404, 'FOLLOW_TARGET_NOT_FOUND');
    const items =
      userId === getMockCurrentUserProfile().id
        ? readFollowing().flatMap((id) => {
            const member = profile(request, id);
            return member ? [member] : [];
          })
        : [];
    return HttpResponse.json({ items, nextCursor: null, hasNext: false });
  }),
  http.put(`${BASE_PATH}/follow`, ({ request, params }): Response =>
    changeFollowing(request, String(params.userId), true),
  ),
  http.delete(`${BASE_PATH}/follow`, ({ request, params }): Response =>
    changeFollowing(request, String(params.userId), false),
  ),
];
