import { useCallback, useState } from 'react';
import {
  createCharacter,
  updateCharacter,
  type Character,
  type CharacterInput,
} from '../../domain/character/character';
import type { ApiRequest } from '../../shared/api';
import { CHARACTER_EDIT_COPY } from './copy';

interface CharacterSaveOptions {
  readonly input: CharacterInput;
  readonly onSuccess: (saved: Character) => void;
  readonly onError: (error: Error) => void;
}

interface CharacterSaveState {
  readonly request: ApiRequest<Character>;
  readonly execute: (options: CharacterSaveOptions) => Promise<void>;
}

/** 캐릭터를 저장한다. 수정할 캐릭터가 없으면 새로 등록한다. */
const useCharacterSave = ({
  current,
}: {
  readonly current: Character | null;
}): CharacterSaveState => {
  const [request, setRequest] = useState<ApiRequest<Character>>({
    status: 'idle',
  });

  const execute = useCallback(
    async ({
      input,
      onSuccess,
      onError,
    }: CharacterSaveOptions): Promise<void> => {
      if (request.status === 'loading') return;
      setRequest({ status: 'loading' });

      let saved: Character;
      try {
        saved =
          current === null
            ? await createCharacter(input)
            : await updateCharacter(current.id, current.version, input);
      } catch (error: unknown) {
        const requestError =
          error instanceof Error
            ? error
            : new Error(CHARACTER_EDIT_COPY.saveFailed);
        setRequest({ status: 'error', error: requestError });
        onError(requestError);
        return;
      }

      setRequest({ status: 'success', data: saved });
      onSuccess(saved);
    },
    [current, request.status],
  );

  return { request, execute };
};

export default useCharacterSave;
