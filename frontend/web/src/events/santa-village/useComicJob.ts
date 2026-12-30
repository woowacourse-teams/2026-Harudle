import { useEffect, type Dispatch } from 'react';
import {
  DIARY_GENERATION_ERROR_CODE,
  generateDiary,
  getDiaryGenerationStatus,
} from '../../domain/diary/diaryGenerate';
import { getDiaryDetail } from '../../domain/diary/diaryDetail';
import { RequestError } from '../../shared/api';
import { DIARY_GENERATION_FAILURE_MESSAGES } from '../../shared/errorMessage';
import { getToday } from '../../shared/utils';
import { isTermsRequired } from './api/terms';
import { SANTA_VILLAGE_COPY } from './copy';
import { MAX_POLLS, POLL_MS, shouldKeepPolling } from './flow/comicPoll';
import type { FriendEvent, FriendState } from './flow/friendFlow';

const today = (): string => {
  const { year, month, day } = getToday();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

// 서버가 알려 준 사유만 보여 주고, 응답을 읽지 못한 오류는 이벤트 문구로 바꾼다.
const messageOf = (error: unknown): string =>
  error instanceof RequestError
    ? error.message
    : SANTA_VILLAGE_COPY.error.generation;

// 친구의 이야기를 하루들 네컷만화 생성에 그대로 맡긴다. 전역 생성 알림 저장소는 쓰지 않아 다른 화면으로 끌려가지 않는다.
export const useComicJob = (
  state: FriendState,
  dispatch: Dispatch<FriendEvent>,
): void => {
  const job = state.step === 'making' ? state.comic : null;
  const story = state.step === 'making' ? state.draft.story : '';
  const idempotencyKey =
    state.step === 'making' && job?.status === 'requesting'
      ? state.draft.idempotencyKey
      : null;
  const generationId = job?.status === 'drawing' ? job.generationId : null;

  useEffect((): (() => void) | undefined => {
    if (!idempotencyKey) return undefined;
    let active = true;
    generateDiary({ diaryDate: today(), sourceText: story, idempotencyKey })
      .then((response): void => {
        if (active)
          dispatch({
            type: 'generationAccepted',
            generationId: response.generation.id,
          });
      })
      .catch((error: unknown): void => {
        if (!active) return;
        if (isTermsRequired(error)) dispatch({ type: 'termsRequired' });
        else if (
          error instanceof RequestError &&
          error.problem.code ===
            DIARY_GENERATION_ERROR_CODE.DAILY_LIMIT_EXCEEDED
        )
          dispatch({ type: 'limitReached', reason: 'generation', draft: null });
        else dispatch({ type: 'generationFailed', message: messageOf(error) });
      });
    return (): void => {
      active = false;
    };
  }, [idempotencyKey, story, dispatch]);

  useEffect((): (() => void) | undefined => {
    if (!generationId) return undefined;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = (message: string): void =>
      dispatch({ type: 'generationFailed', message });
    const check = async (): Promise<void> => {
      attempts += 1;
      try {
        const status = await getDiaryGenerationStatus({ generationId });
        if (!active) return;
        if (status.status === 'FAILED') {
          fail(DIARY_GENERATION_FAILURE_MESSAGES[status.errorCode][0]);
          return;
        }
        if (status.status === 'SUCCEEDED') {
          const detail = await getDiaryDetail({ diaryId: status.diaryId });
          if (!active) return;
          dispatch({
            type: 'generationSucceeded',
            comic: {
              generationId,
              title: detail.generation.title,
              imageUrl: detail.generation.imageUrl,
            },
          });
          return;
        }
        if (attempts >= MAX_POLLS) {
          fail(SANTA_VILLAGE_COPY.error.generation);
          return;
        }
      } catch (error: unknown) {
        if (!active) return;
        if (!shouldKeepPolling(error, attempts)) {
          fail(messageOf(error));
          return;
        }
      }
      timer = setTimeout((): void => void check(), POLL_MS);
    };
    void check();
    return (): void => {
      active = false;
      clearTimeout(timer);
    };
  }, [generationId, dispatch]);
};
