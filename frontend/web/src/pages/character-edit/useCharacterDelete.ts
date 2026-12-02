import { useCallback, useState } from 'react';
import {
  deleteCharacter,
  type Character,
} from '../../domain/character/character';
import type { ApiRequest } from '../../shared/api';
import { CHARACTER_EDIT_COPY } from './copy';

interface CharacterDeleteOptions {
  readonly onSuccess: () => void;
}

interface CharacterDeleteState {
  readonly request: ApiRequest<void>;
  readonly reset: () => void;
  readonly execute: (options: CharacterDeleteOptions) => Promise<void>;
}

const useCharacterDelete = ({
  characterId,
}: {
  readonly characterId: Character['id'];
}): CharacterDeleteState => {
  const [request, setRequest] = useState<ApiRequest<void>>({ status: 'idle' });

  const execute = useCallback(
    async ({ onSuccess }: CharacterDeleteOptions): Promise<void> => {
      if (request.status === 'loading') return;
      setRequest({ status: 'loading' });

      try {
        await deleteCharacter(characterId);
      } catch (error: unknown) {
        setRequest({
          status: 'error',
          error:
            error instanceof Error
              ? error
              : new Error(CHARACTER_EDIT_COPY.deleteFailed),
        });
        return;
      }

      setRequest({ status: 'success', data: undefined });
      onSuccess();
    },
    [characterId, request.status],
  );

  const reset = (): void => setRequest({ status: 'idle' });

  return { request, execute, reset };
};

export default useCharacterDelete;
