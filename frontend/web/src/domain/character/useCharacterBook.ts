import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiRequest } from '../../shared/api';
import { getCharacters, type Character } from './character';

export interface CharacterBook {
  readonly characters: readonly Character[];
}

/** 내 캐릭터 목록을 불러온다. 목록과 편집 화면이 같은 요청 상태와 다시 불러오기를 쓴다. */
const useCharacterBook = (): {
  readonly request: ApiRequest<CharacterBook>;
  readonly reload: () => Promise<void>;
} => {
  const [request, setRequest] = useState<ApiRequest<CharacterBook>>({
    status: 'loading',
  });
  const controllerRef = useRef<AbortController | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setRequest({ status: 'loading' });
    try {
      const characters = await getCharacters(controller.signal);
      if (controller.signal.aborted) return;
      setRequest({ status: 'success', data: { characters } });
    } catch (caught: unknown) {
      if (controller.signal.aborted) return;
      setRequest({
        status: 'error',
        error:
          caught instanceof Error
            ? caught
            : new Error('캐릭터를 불러오지 못했어요. 다시 시도해 주세요.'),
      });
    }
  }, []);

  useEffect((): (() => void) => {
    // 최초 조회도 다시 불러오기와 같은 요청 경로로 시작한다. 차단 목록 조회와 같은 방식이다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    return (): void => controllerRef.current?.abort();
  }, [reload]);

  return { request, reload };
};

export default useCharacterBook;
