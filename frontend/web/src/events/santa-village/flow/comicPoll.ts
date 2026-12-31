import { RequestError } from '../../../shared/api';
import { ERROR_MESSAGES } from '../../../shared/errorMessage';

export const POLL_MS = 3000;
// 생성 대기와 처리 제한 시간을 넉넉히 덮는 10분이다.
export const MAX_POLLS = 200;

// 서버가 HTML 오류 페이지를 돌려준 경우다. 배포 중인 게이트웨이 오류일 수 있어 다시 확인한다.
const GATEWAY_FAILURE: ReadonlySet<string> = new Set([
  ERROR_MESSAGES.DIARY_GENERATION_STATUS_FETCH_FAILED,
  ERROR_MESSAGES.DIARY_DETAIL_FETCH_FAILED,
]);

// 연결이 끊기거나 서버가 잠깐 실패하면 다시 확인하고, 요청이 거절됐거나 응답을 읽을 수 없으면 멈춘다.
export const shouldKeepPolling = (
  error: unknown,
  attempts: number,
): boolean => {
  if (attempts >= MAX_POLLS) return false;
  if (error instanceof RequestError)
    return error.problem.status >= 500 || error.problem.status === 429;
  if (error instanceof TypeError) return true;
  return error instanceof Error && GATEWAY_FAILURE.has(error.message);
};
