/** @jest-environment node */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import * as auth from '../shared/auth';
import { createFeedComment } from '../domain/feeds/feedCommentCreate';
import { deleteFeedComment } from '../domain/feeds/feedCommentDelete';
import {
  getFeedComments,
  isFeedCommentsResponse,
  type FeedCommentsResponse,
} from '../domain/feeds/feedComments';
import {
  FEED_MOCK_CSRF_TOKEN,
  feedHandlers,
  resetFeedMockState,
} from './feedHandlers';
import { MOCK_SCENARIO_HEADER, MOCK_SCENARIOS } from './mockScenarios';

jest.mock('msw', () => {
  class MockHttpResponse extends Response {
    static json(data: unknown, init: ResponseInit = {}): MockHttpResponse {
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type'))
        headers.set('Content-Type', 'application/json');
      return new MockHttpResponse(JSON.stringify(data), { ...init, headers });
    }
  }

  const createHandler = (method: string) => {
    return (path: string, resolver: unknown) => ({ method, path, resolver });
  };

  return {
    delay: () => Promise.resolve(),
    http: {
      get: createHandler('GET'),
      put: createHandler('PUT'),
      post: createHandler('POST'),
      delete: createHandler('DELETE'),
    },
    HttpResponse: MockHttpResponse,
  };
});

jest.mock('../assets/images/diary-four-panel.webp', () => 'diary.webp');
jest.mock('../assets/icons/article_person.svg', () => 'profile.svg');

interface MockHandler {
  method: string;
  path: string;
  resolver: (args: {
    request: Request;
    params: Record<string, string>;
  }) => Promise<Response>;
}

// jest.mock에서 만든 핸들러의 내부 형태를 테스트에서만 사용한다.
const handlers = feedHandlers as unknown as MockHandler[];
const memberHeaders = {
  Authorization: 'Bearer mock-access-token',
};
const commentMutationHeaders = {
  ...memberHeaders,
  'X-XSRF-TOKEN': FEED_MOCK_CSRF_TOKEN,
};
const ownFeedId = '00000000-0000-4000-8000-000000000001';
const otherFeedId = '00000000-0000-4000-8000-000000000002';

const requestApi = async (
  path: string,
  init?: RequestInit,
): Promise<Response> => {
  const request = new Request(`http://localhost${path}`, init);
  const pathname = new URL(request.url).pathname;
  for (const handler of handlers) {
    if (handler.method !== request.method) continue;
    const pattern = new RegExp(
      `^${handler.path.replace(/:(feedId|commentId)/g, '([^/]+)')}$`,
    );
    const match = pathname.match(pattern);
    if (match) {
      return handler.resolver({
        request,
        params: { feedId: match[1] ?? '', commentId: match[1] ?? '' },
      });
    }
  }
  throw new Error(`MSW 핸들러가 없습니다: ${request.method} ${path}`);
};

const listFeeds = async (
  query = '',
  headers?: HeadersInit,
): Promise<{
  items: Record<string, unknown>[];
  nextCursor: string | null;
  hasNext: boolean;
}> => {
  const response = await requestApi(`/api/v1/feeds${query}`, { headers });
  const data: unknown = await response.json();
  if (
    response.status !== 200 ||
    typeof data !== 'object' ||
    data === null ||
    !('items' in data) ||
    !Array.isArray(data.items) ||
    !('nextCursor' in data) ||
    (data.nextCursor !== null && typeof data.nextCursor !== 'string') ||
    !('hasNext' in data) ||
    typeof data.hasNext !== 'boolean'
  )
    throw new Error('피드 목록 응답 형식이 올바르지 않습니다.');

  const items: Record<string, unknown>[] = [];
  const rawItems: readonly unknown[] = data.items;
  for (const item of rawItems) {
    if (typeof item !== 'object' || item === null)
      throw new Error('피드 형식이 올바르지 않습니다.');
    items.push(Object.fromEntries(Object.entries(item)));
  }
  return { items, nextCursor: data.nextCursor, hasNext: data.hasNext };
};

const readCommentPage = async (
  response: Response,
): Promise<FeedCommentsResponse> => {
  const data: unknown = await response.json();
  if (!isFeedCommentsResponse(data))
    throw new Error('댓글 목록 응답 형식이 올바르지 않습니다.');
  return data;
};

beforeEach(() => resetFeedMockState());
afterEach((): void => {
  jest.restoreAllMocks();
});

describe('댓글 변경 CSRF 계약', (): void => {
  const ownCommentId = '10000000-0000-4000-8000-000000000001';

  it.each([undefined, 'invalid-token'])(
    'CSRF가 누락되거나 잘못되면 작성·삭제와 댓글 개수 변경을 막는다: %s',
    async (csrfToken): Promise<void> => {
      const headers = new Headers(memberHeaders);
      if (csrfToken !== undefined) headers.set('X-XSRF-TOKEN', csrfToken);

      const responses = [
        await requestApi(`/api/v1/feeds/${ownFeedId}/comments`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ content: '새 댓글' }),
        }),
        await requestApi(`/api/v1/comments/${ownCommentId}`, {
          method: 'DELETE',
          headers,
        }),
      ];
      for (const response of responses) {
        expect(response.status).toBe(403);
        await expect(response.json()).resolves.toMatchObject({
          code: 'INVALID_CSRF_TOKEN',
        });
      }

      const feed = await requestApi(`/api/v1/feeds/${ownFeedId}`);
      await expect(feed.json()).resolves.toMatchObject({ commentCount: 24 });
      const comments = await readCommentPage(
        await requestApi(`/api/v1/feeds/${ownFeedId}/comments`),
      );
      expect(comments.items[0].id).toBe(ownCommentId);
    },
  );

  it('클라이언트가 발급받은 CSRF로 댓글을 작성하고 삭제한다', async (): Promise<void> => {
    const requestCsrfToken = jest
      .spyOn(auth, 'requestCsrfToken')
      .mockResolvedValue(FEED_MOCK_CSRF_TOKEN);
    jest
      .spyOn(auth, 'authFetch')
      .mockImplementation((info, init): Promise<Response> => {
        if (typeof info !== 'string')
          throw new Error('문자열 주소가 필요합니다.');
        const headers = new Headers(init?.headers);
        headers.set('Authorization', memberHeaders.Authorization);
        return requestApi(info, { ...init, headers });
      });

    const comment = await createFeedComment({
      feedId: ownFeedId,
      content: '  새 댓글  ',
    });
    expect(comment).toMatchObject({ content: '새 댓글', isMine: true });
    const createdFeed = await requestApi(`/api/v1/feeds/${ownFeedId}`);
    await expect(createdFeed.json()).resolves.toMatchObject({
      commentCount: 25,
    });

    await deleteFeedComment({ commentId: comment.id });
    const deletedFeed = await requestApi(`/api/v1/feeds/${ownFeedId}`);
    await expect(deletedFeed.json()).resolves.toMatchObject({
      commentCount: 24,
    });
    expect(requestCsrfToken).toHaveBeenCalledTimes(2);
  });

  it.each(['create', 'delete'] as const)(
    'CSRF 발급 실패 시 댓글 변경 요청을 보내지 않는다: %s',
    async (operation): Promise<void> => {
      const error = new Error('CSRF 발급 실패');
      jest.spyOn(auth, 'requestCsrfToken').mockRejectedValue(error);
      const authFetch = jest.spyOn(auth, 'authFetch');
      const request =
        operation === 'create'
          ? createFeedComment({ feedId: ownFeedId, content: '새 댓글' })
          : deleteFeedComment({ commentId: ownCommentId });

      await expect(request).rejects.toBe(error);
      expect(authFetch).not.toHaveBeenCalled();
    },
  );
});

describe('피드 페이지 MSW', () => {
  it('비로그인 카테고리와 목록 조회, 기본 크기, 마지막 페이지를 지원한다', async () => {
    const categories = await requestApi('/api/v1/categories');
    await expect(categories.json()).resolves.toEqual([
      { id: 1, name: '일상', sortOrder: 0, active: true },
      { id: 2, name: '우테코', sortOrder: 1, active: true },
      { id: 3, name: '싸피', sortOrder: 2, active: true },
      { id: 4, name: '소마', sortOrder: 3, active: true },
      { id: 5, name: '현대', sortOrder: 4, active: true },
      { id: 6, name: '개발', sortOrder: 5, active: true },
      { id: 7, name: '여행', sortOrder: 6, active: true },
      { id: 9, name: '운동', sortOrder: 7, active: true },
      { id: 10, name: '맛집', sortOrder: 8, active: true },
      { id: 11, name: '반려동물', sortOrder: 9, active: true },
      { id: 12, name: '공부', sortOrder: 10, active: true },
      { id: 13, name: '회사생활', sortOrder: 11, active: true },
      { id: 14, name: '연애', sortOrder: 12, active: true },
      { id: 15, name: '음악', sortOrder: 13, active: true },
      { id: 16, name: '게임', sortOrder: 14, active: true },
      { id: 8, name: '취미', sortOrder: 15, active: true },
    ]);
    const first = await listFeeds();
    expect(first.items).toHaveLength(20);
    expect(first.hasNext).toBe(true);
    expect(
      first.items.every(
        (feed): boolean => feed.isMine === false && feed.likedByMe === false,
      ),
    ).toBe(true);
    if (!first.nextCursor) throw new Error('다음 커서가 없습니다.');
    const last = await listFeeds(
      `?cursor=${encodeURIComponent(first.nextCursor)}`,
    );
    expect(last.items).toHaveLength(4);
    expect(last.nextCursor).toBeNull();
    expect(last.hasNext).toBe(false);
    expect(
      new Set([...first.items, ...last.items].map((feed) => feed.id)).size,
    ).toBe(24);
  });

  it('카테고리 필터와 최신순의 동일 시각 ID 내림차순을 반영한다', async () => {
    for (const [index, name] of [
      '일상',
      '우테코',
      '싸피',
      '소마',
      '현대',
      '개발',
      '여행',
      '취미',
    ].entries()) {
      const id = index + 1;
      const filtered = await listFeeds(`?categoryId=${id}&size=50`);
      expect(filtered.items).toHaveLength(3);
      expect(
        filtered.items.every(
          (feed): boolean =>
            JSON.stringify(feed.category) === JSON.stringify({ id, name }),
        ),
      ).toBe(true);
    }
    const latest = await listFeeds('?size=2');
    expect(latest.items.map((feed) => feed.id)).toEqual([
      otherFeedId,
      ownFeedId,
    ]);
  });

  it('잘못된 조건과 다른 조건의 커서를 거부한다', async () => {
    for (const query of [
      'sort=INVALID',
      'size=0',
      'size=51',
      'size=1.5',
      'categoryId=abc',
    ]) {
      const response = await requestApi(`/api/v1/feeds?${query}`);
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
    expect((await requestApi('/api/v1/feeds?categoryId=999')).status).toBe(404);
    const first = await listFeeds('?size=1');
    for (const query of ['sort=POPULAR', 'categoryId=1']) {
      const response = await requestApi(
        `/api/v1/feeds?${query}&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
      );
      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toBe(
        'application/problem+json',
      );
      await expect(response.json()).resolves.toMatchObject({
        code: 'INVALID_CURSOR',
      });
    }
    expect((await requestApi('/api/v1/feeds?cursor=broken')).status).toBe(400);
  });

  it('반복 좋아요가 중복 증감하지 않고 로그인 목록에 반영된다', async () => {
    const path = `/api/v1/feeds/${ownFeedId}/like`;
    for (let i = 0; i < 2; i += 1) {
      const response = await requestApi(path, {
        method: 'PUT',
        headers: memberHeaders,
      });
      await expect(response.json()).resolves.toEqual({
        likedByMe: true,
        likeCount: 1,
      });
    }
    const member = await listFeeds('', memberHeaders);
    expect(
      member.items.find((feed): boolean => feed.id === ownFeedId),
    ).toMatchObject({ likedByMe: true, isMine: true, likeCount: 1 });
    const guest = await listFeeds();
    expect(
      guest.items.find((feed): boolean => feed.id === ownFeedId),
    ).toMatchObject({ likedByMe: false, isMine: false, likeCount: 1 });
    for (let i = 0; i < 2; i += 1) {
      const response = await requestApi(path, {
        method: 'DELETE',
        headers: memberHeaders,
      });
      await expect(response.json()).resolves.toEqual({
        likedByMe: false,
        likeCount: 0,
      });
    }
  });

  it('인기순에 좋아요 수 변경과 동점 정렬을 반영한다', async () => {
    const first = await listFeeds('?sort=POPULAR&size=2');
    const secondId = first.items[1].id;
    if (typeof secondId !== 'string') throw new Error('피드 ID가 없습니다.');
    expect(first.items.map((feed) => feed.likeCount)).toEqual([12, 12]);
    await requestApi(`/api/v1/feeds/${secondId}/like`, {
      method: 'PUT',
      headers: memberHeaders,
    });
    const updated = await listFeeds('?sort=POPULAR&size=1');
    expect(updated.items[0]).toMatchObject({ id: secondId, likeCount: 13 });
  });

  it('Bearer 인증과 소유권을 검사하고 본인 피드만 삭제한다', async () => {
    expect(
      (
        await requestApi('/api/v1/feeds', {
          headers: { Authorization: 'Bearer expired' },
        })
      ).status,
    ).toBe(401);
    expect(
      (await requestApi(`/api/v1/feeds/${ownFeedId}/like`, { method: 'PUT' }))
        .status,
    ).toBe(401);
    expect(
      (
        await requestApi(`/api/v1/feeds/${ownFeedId}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer expired' },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await requestApi(`/api/v1/feeds/${otherFeedId}`, {
          method: 'DELETE',
          headers: memberHeaders,
        })
      ).status,
    ).toBe(403);
    const deleted = await requestApi(`/api/v1/feeds/${ownFeedId}`, {
      method: 'DELETE',
      headers: memberHeaders,
    });
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
    expect(
      (await listFeeds('?size=50')).items.some(
        (feed): boolean => feed.id === ownFeedId,
      ),
    ).toBe(false);
    const missing = await requestApi(`/api/v1/feeds/${ownFeedId}/like`, {
      method: 'PUT',
      headers: memberHeaders,
    });
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toMatchObject({
      code: 'FEED_NOT_FOUND',
    });
  });
});

describe('피드 검색 MSW 계약', (): void => {
  it('다음 페이지 없이 검색어 글자 수만큼의 공개 피드를 돌려준다', async (): Promise<void> => {
    const result = await listFeeds('/search?q=고양이');
    expect(result.items).toHaveLength(3);
    expect(result.nextCursor).toBeNull();
    expect(result.hasNext).toBe(false);
    expect(
      result.items.every(
        (feed): boolean => feed.isMine === false && feed.likedByMe === false,
      ),
    ).toBe(true);

    const trimmed = await listFeeds(
      `/search?q=${encodeURIComponent('  고양이  ')}`,
    );
    // imageUrlExpiresAt은 응답 시각마다 달라져 같은 피드인지만 비교한다.
    expect(trimmed.items.map((feed) => feed.id)).toEqual(
      result.items.map((feed) => feed.id),
    );

    const capped = await listFeeds(
      `/search?q=${'가'.repeat(30)}&size=6`,
      memberHeaders,
    );
    expect(capped.items).toHaveLength(6);
    expect(new Set(capped.items.map((feed) => feed.id)).size).toBe(6);

    const longest = await listFeeds(`/search?q=${'가'.repeat(50)}`);
    expect(longest.items).toHaveLength(20);
  });

  it('검색어가 다르면 글자 수가 같아도 다른 피드를 돌려준다', async (): Promise<void> => {
    const ids = async (query: string): Promise<unknown[]> => {
      const result = await listFeeds(`/search?q=${encodeURIComponent(query)}`);
      return result.items.map((feed) => feed.id);
    };

    const cat = await ids('고양이');
    expect(await ids('고양이')).toEqual(cat);
    expect(await ids('강아지')).not.toEqual(cat);
    expect(await ids('비 오는 날')).toHaveLength(6);
  });

  it('비었거나 50자를 넘는 검색어와 잘못된 size를 거부한다', async (): Promise<void> => {
    const invalidQueries = [
      '',
      '?q=',
      `?q=${encodeURIComponent('   ')}`,
      `?q=${'가'.repeat(51)}`,
      '?q=고양이&size=0',
      '?q=고양이&size=51',
      '?q=고양이&size=abc',
    ];
    for (const query of invalidQueries) {
      const response = await requestApi(`/api/v1/feeds/search${query}`);
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }

    const longest = await requestApi(
      `/api/v1/feeds/search?q=${'가'.repeat(50)}`,
    );
    expect(longest.status).toBe(200);
  });

  it('결과 없음과 색인 준비 중 시나리오를 재현한다', async (): Promise<void> => {
    const empty = await listFeeds('/search?q=보라색 우산 든 펭귄', {
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchEmpty,
    });
    expect(empty).toEqual({ items: [], nextCursor: null, hasNext: false });

    const unavailable = await requestApi('/api/v1/feeds/search?q=고양이', {
      headers: { [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchUnavailable },
    });
    expect(unavailable.status).toBe(503);
    await expect(unavailable.json()).resolves.toMatchObject({
      code: 'SEARCH_UNAVAILABLE',
      detail: '검색을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.',
    });
  });
});

describe('피드 상세와 댓글 MSW 계약', (): void => {
  const commentPath = `/api/v1/feeds/${ownFeedId}/comments`;
  it('상세를 공개 조회하고 로그인 시 소유권·좋아요를 개인화한다', async (): Promise<void> => {
    const guest = await requestApi(`/api/v1/feeds/${ownFeedId}`);
    await expect(guest.json()).resolves.toMatchObject({
      id: ownFeedId,
      isMine: false,
      likedByMe: false,
      commentCount: 24,
    });
    const member = await requestApi(`/api/v1/feeds/${ownFeedId}`, {
      headers: memberHeaders,
    });
    await expect(member.json()).resolves.toMatchObject({
      isMine: true,
      shareUrl: `http://localhost/feeds/${ownFeedId}`,
    });
    expect((await requestApi('/api/v1/feeds/not-a-uuid')).status).toBe(400);
  });

  it('댓글을 오래된 순으로 페이지 조회하고 다른 피드의 커서를 거부한다', async (): Promise<void> => {
    const first = await requestApi(`${commentPath}?size=20`);
    const data = await readCommentPage(first);
    expect(data.items).toHaveLength(20);
    expect(
      data.items.every(
        (item: { readonly isMine: boolean }): boolean => item.isMine === false,
      ),
    ).toBe(true);
    const last = await requestApi(
      `${commentPath}?cursor=${encodeURIComponent(data.nextCursor ?? '')}`,
    );
    const lastData = await readCommentPage(last);
    expect(lastData.items).toHaveLength(4);
    expect(lastData.hasNext).toBe(false);
    expect(lastData.nextCursor).toBeNull();
    expect(
      new Set(
        [...data.items, ...lastData.items].map(
          (item: { readonly id: string }): string => item.id,
        ),
      ).size,
    ).toBe(24);
    const invalid = await requestApi(
      `/api/v1/feeds/${otherFeedId}/comments?cursor=${encodeURIComponent(data.nextCursor ?? '')}`,
    );
    await expect(invalid.json()).resolves.toMatchObject({
      code: 'INVALID_CURSOR',
    });
  });

  it('댓글 API가 서버 커서를 요청에 전달해 다음 페이지를 조회한다', async (): Promise<void> => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((info, init): Promise<Response> => {
        if (typeof info !== 'string')
          throw new Error('댓글 API 요청 주소는 문자열이어야 합니다.');
        return requestApi(info, init);
      });

    try {
      const first = await getFeedComments({ feedId: ownFeedId });
      expect(first.items).toHaveLength(20);
      if (!first.nextCursor) throw new Error('다음 커서가 없습니다.');

      const last = await getFeedComments({
        feedId: ownFeedId,
        cursor: first.nextCursor,
      });
      expect(last.items).toHaveLength(4);
      expect(last.hasNext).toBe(false);
      expect(last.nextCursor).toBeNull();
      expect(
        new Set([...first.items, ...last.items].map(({ id }): string => id))
          .size,
      ).toBe(24);
    } finally {
      fetch.mockRestore();
    }
  });

  it('댓글 100 code point와 공백 제거를 적용하고 인증·잘못된 본문을 검사한다', async (): Promise<void> => {
    expect((await requestApi(commentPath, { method: 'POST' })).status).toBe(
      401,
    );
    for (const content of ['   ', '😀'.repeat(101)]) {
      const invalid = await requestApi(commentPath, {
        method: 'POST',
        headers: commentMutationHeaders,
        body: JSON.stringify({ content }),
      });
      await expect(invalid.json()).resolves.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
    const response = await requestApi(commentPath, {
      method: 'POST',
      headers: commentMutationHeaders,
      body: JSON.stringify({ content: `  ${'😀'.repeat(100)}  ` }),
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      content: '😀'.repeat(100),
      isMine: true,
    });
    const feed = await requestApi(`/api/v1/feeds/${ownFeedId}`);
    await expect(feed.json()).resolves.toMatchObject({ commentCount: 25 });
  });

  it('소유한 댓글만 삭제하고 개수를 갱신하며 피드 삭제 시 댓글 조회도 차단한다', async (): Promise<void> => {
    const response = await requestApi(`${commentPath}?size=2`, {
      headers: memberHeaders,
    });
    const data = await readCommentPage(response);
    const ownCommentId = data.items[0].id;
    const otherCommentId = data.items[1].id;
    expect(
      (
        await requestApi(`/api/v1/comments/${otherCommentId}`, {
          method: 'DELETE',
          headers: commentMutationHeaders,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await requestApi(`/api/v1/comments/${ownCommentId}`, {
          method: 'DELETE',
          headers: commentMutationHeaders,
        })
      ).status,
    ).toBe(204);
    const missing = await requestApi(`/api/v1/comments/${ownCommentId}`, {
      method: 'DELETE',
      headers: commentMutationHeaders,
    });
    await expect(missing.json()).resolves.toMatchObject({
      code: 'COMMENT_NOT_FOUND',
    });
    const feed = await requestApi(`/api/v1/feeds/${ownFeedId}`);
    await expect(feed.json()).resolves.toMatchObject({ commentCount: 23 });
    const nextPage = await requestApi(
      `${commentPath}?cursor=${encodeURIComponent(data.nextCursor ?? '')}`,
    );
    expect(nextPage.status).toBe(200);
    await requestApi(`/api/v1/feeds/${ownFeedId}`, {
      method: 'DELETE',
      headers: memberHeaders,
    });
    for (const path of [`/api/v1/feeds/${ownFeedId}`, commentPath]) {
      const deleted = await requestApi(path);
      await expect(deleted.json()).resolves.toMatchObject({
        code: 'FEED_NOT_FOUND',
      });
    }
  });
});
