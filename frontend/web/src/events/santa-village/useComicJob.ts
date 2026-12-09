import { useEffect, type Dispatch } from 'react';
import {
  generateDiary,
  getDiaryGenerationStatus,
} from '../../domain/diary/diaryGenerate';
import { getDiaryDetail } from '../../domain/diary/diaryDetail';
import { DIARY_GENERATION_FAILURE_MESSAGES } from '../../shared/errorMessage';
import { getToday } from '../../shared/utils';
import { SANTA_VILLAGE_COPY } from './copy';
import type { FriendEvent, FriendState } from './flow/friendFlow';

const POLL_MS = 3000;

const today = (): string => {
  const { year, month, day } = getToday();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : SANTA_VILLAGE_COPY.error.generation;

// 친구의 이야기를 하루들 네컷만화 생성에 그대로 맡긴다. 전역 생성 알림 저장소는 쓰지 않아 다른 화면으로 끌려가지 않는다.
export const useComicJob = (
  state: FriendState,
  dispatch: Dispatch<FriendEvent>,
): void => {
  const job = state.step === 'making' ? state.comic : null;
  const story = state.step === 'making' ? state.draft.story : '';
  const idempotencyKey =
    job?.status === 'requesting' ? job.idempotencyKey : null;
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
        if (active)
          dispatch({ type: 'generationFailed', message: messageOf(error) });
      });
    return (): void => {
      active = false;
    };
  }, [idempotencyKey, story, dispatch]);

  useEffect((): (() => void) | undefined => {
    if (!generationId) return undefined;
    let active = true;
    const check = async (): Promise<void> => {
      const status = await getDiaryGenerationStatus({ generationId });
      if (!active) return;
      if (status.status === 'FAILED') {
        dispatch({
          type: 'generationFailed',
          message: DIARY_GENERATION_FAILURE_MESSAGES[status.errorCode][0],
        });
        return;
      }
      if (status.status !== 'SUCCEEDED') return;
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
    };
    // 조회가 잠깐 실패해도 다음 주기에 다시 확인한다.
    const timer = setInterval((): void => {
      void check().catch((): void => {});
    }, POLL_MS);
    return (): void => {
      active = false;
      clearInterval(timer);
    };
  }, [generationId, dispatch]);
};
