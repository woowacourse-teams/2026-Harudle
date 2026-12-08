import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCharacters,
  type Character,
} from '../../domain/character/character';
import type { ApiRequest } from '../api';
import { CHARACTER_COPY } from './copy';

export interface CharacterBook {
  readonly characters: readonly Character[];
}

/** 내 캐릭터 목록을 불러온다. 목록과 편집 화면이 같은 요청 상태와 다시 불러오기를 쓴다. */
const useCharacterBook = (): {
  readonly request: ApiRequest<CharacterBook>;
  readonly refreshRequest: ApiRequest<void>;
  readonly reload: () => Promise<void>;
  readonly refresh: () => Promise<void>;
} => {
  const [request, setRequest] = useState<ApiRequest<CharacterBook>>({
    status: 'loading',
  });
  const [refreshRequest, setRefreshRequest] = useState<ApiRequest<void>>({
    status: 'idle',
  });
  const controllerRef = useRef<AbortController | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setRequest({ status: 'loading' });
    setRefreshRequest({ status: 'idle' });
    try {
      const characters = await getCharacters({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setRequest({ status: 'success', data: { characters } });
    } catch (caught: unknown) {
      if (controller.signal.aborted) return;
      setRequest({
        status: 'error',
        error:
          caught instanceof Error
            ? caught
            : new Error(CHARACTER_COPY.loadFailed),
      });
    }
  }, []);

  useEffect((): (() => void) => {
    // 최초 조회도 다시 불러오기와 같은 요청 경로로 시작한다. 차단 목록 조회와 같은 방식이다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    return (): void => controllerRef.current?.abort();
  }, [reload]);

  // 목록을 유지한 채 다시 받고, 실패해도 기존 목록을 그대로 둔다.
  const refresh = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setRefreshRequest({ status: 'loading' });
    try {
      const characters = await getCharacters({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setRequest({ status: 'success', data: { characters } });
      setRefreshRequest({ status: 'success', data: undefined });
    } catch (caught: unknown) {
      if (controller.signal.aborted) return;
      setRefreshRequest({
        status: 'error',
        error:
          caught instanceof Error
            ? caught
            : new Error(CHARACTER_COPY.loadFailed),
      });
    }
  }, []);

  return { request, refreshRequest, reload, refresh };
};

export default useCharacterBook;
