import { describe, expect, it } from '@jest/globals';
import { RequestError } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { getSearchErrorMessage } from './searchErrors';

describe('getSearchErrorMessage', (): void => {
  it('서버가 보낸 오류는 서버 문구를 그대로 보여준다', (): void => {
    const error = new RequestError({
      type: 'urn:harudle:problem:search-unavailable',
      title: 'SEARCH_UNAVAILABLE',
      status: 503,
      detail: '검색을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.',
      instance: '/api/v1/feeds/search',
      code: 'SEARCH_UNAVAILABLE',
      traceId: 'trace-id',
    });

    expect(getSearchErrorMessage(error)).toBe(
      '검색을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.',
    );
  });

  it('네트워크 실패처럼 서버 오류가 아니면 공통 문구를 보여준다', (): void => {
    expect(getSearchErrorMessage(new TypeError('Failed to fetch'))).toBe(
      ERROR_MESSAGES.FEED_SEARCH_FETCH_FAILED,
    );
  });
});
