import { describe, expect, it } from '@jest/globals';
import { RequestError, type ErrorStatus } from '../../../shared/api';
import { ERROR_MESSAGES } from '../../../shared/errorMessage';
import { MAX_POLLS, shouldKeepPolling } from './comicPoll';

const problem = (status: ErrorStatus): RequestError =>
  new RequestError({
    type: 'about:blank',
    title: 'failed',
    status,
    detail: '실패했어요.',
    instance: '/api/v1/diary-generations/g-1',
    code: 'FAILED',
  });

describe('네컷만화 생성 확인', () => {
  it('연결이 끊기거나 서버가 잠깐 실패하면 다시 확인한다', () => {
    expect(shouldKeepPolling(new TypeError('Failed to fetch'), 1)).toBe(true);
    expect(shouldKeepPolling(problem(503), 1)).toBe(true);
    expect(shouldKeepPolling(problem(429), 1)).toBe(true);
    expect(
      shouldKeepPolling(
        new Error(ERROR_MESSAGES.DIARY_GENERATION_STATUS_FETCH_FAILED),
        1,
      ),
    ).toBe(true);
  });

  it('요청이 거절되면 멈춘다', () => {
    expect(shouldKeepPolling(problem(404), 1)).toBe(false);
    expect(shouldKeepPolling(problem(403), 1)).toBe(false);
  });

  it('응답을 읽을 수 없으면 멈춘다', () => {
    expect(
      shouldKeepPolling(
        new Error(ERROR_MESSAGES.INVALID_DIARY_GENERATION_STATUS_RESPONSE),
        1,
      ),
    ).toBe(false);
    expect(shouldKeepPolling(new SyntaxError('Unexpected token'), 1)).toBe(
      false,
    );
  });

  it('정한 횟수를 넘기면 다시 확인할 수 있는 오류여도 멈춘다', () => {
    expect(shouldKeepPolling(new TypeError('Failed to fetch'), MAX_POLLS)).toBe(
      false,
    );
  });
});
