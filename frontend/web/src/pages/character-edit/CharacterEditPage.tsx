import { css } from '@emotion/react';
import { useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import type { Character } from '../../domain/character/character';
import useCharacterBook, {
  type CharacterBook,
} from '../../shared/character/useCharacterBook';
import CharacterLoadError from '../../shared/character/CharacterLoadError';
import LoadingSpinner from '../../shared/LoadingSpinner';
import PageHeader from '../../shared/PageHeader';
import { useToastContext } from '../../shared/ToastContext';
import { RequestError } from '../../shared/api';
import { isFromApp } from '../../shared/appNavigation';
import { theme } from '../../styles/theme';
import CharacterOptionsButton from './CharacterOptionsButton';
import CharacterForm from './CharacterForm';
import {
  clearChangedErrors,
  createFormState,
  formStateFrom,
  toCharacterInput,
  validateForm,
  type CharacterFormErrors,
  type CharacterFormState,
} from './characterFormState';
import { CHARACTER_EDIT_COPY } from './copy';
import useCharacterSave from './useCharacterSave';

const CHARACTERS_TAB_PATH = '/mypage?tab=characters';

const CharacterEditPage = () => {
  const { characterId } = useParams();
  const location = useLocation();
  const state: unknown = location.state;
  const navigate = useNavigate();
  const returnToCharacters = (): void => {
    if (isFromApp(state)) void navigate(-1);
    else void navigate(CHARACTERS_TAB_PATH, { replace: true });
  };
  const { request, reload } = useCharacterBook();
  const isEdit = characterId !== undefined;
  // 불러온 목록에 있는 캐릭터를 수정할 때만 삭제 메뉴를 둔다.
  const canDelete =
    request.status === 'success' &&
    request.data.characters.some(
      (character): boolean => character.id === characterId,
    );

  return (
    <main css={pageStyle}>
      <PageHeader
        left={
          <button
            type="button"
            aria-label={CHARACTER_EDIT_COPY.back}
            css={backButtonStyle}
            onClick={returnToCharacters}
          >
            <img src={backIcon} alt="" />
          </button>
        }
        title={
          isEdit
            ? CHARACTER_EDIT_COPY.editTitle
            : CHARACTER_EDIT_COPY.createTitle
        }
        right={
          canDelete && characterId !== undefined ? (
            <CharacterOptionsButton
              characterId={characterId}
              onDeleted={returnToCharacters}
            />
          ) : null
        }
      />
      {request.status === 'success' ? (
        <CharacterEditor
          book={request.data}
          characterId={characterId}
          onConflict={reload}
          onSaved={returnToCharacters}
        />
      ) : request.status === 'error' ? (
        <CharacterLoadError
          message={request.error.message}
          onRetry={(): void => void reload()}
        />
      ) : (
        <LoadingSpinner />
      )}
    </main>
  );
};

export default CharacterEditPage;

const CharacterEditor = ({
  book,
  characterId,
  onConflict,
  onSaved,
}: {
  readonly book: CharacterBook;
  readonly characterId: string | undefined;
  readonly onConflict: () => Promise<void>;
  readonly onSaved: () => void;
}): ReactElement => {
  const { addToast } = useToastContext();
  const current =
    characterId === undefined
      ? null
      : (book.characters.find(
          (character): boolean => character.id === characterId,
        ) ?? null);
  const protagonistTaken = book.characters.some(
    (character): boolean =>
      character.role === 'PROTAGONIST' && character.id !== current?.id,
  );
  const [state, setState] = useState<CharacterFormState>(() =>
    current !== null
      ? formStateFrom(current)
      : createFormState(protagonistTaken ? 'FRIEND' : 'PROTAGONIST'),
  );
  const [errors, setErrors] = useState<CharacterFormErrors>({});
  const { request: saveRequest, execute: save } = useCharacterSave({
    current,
  });

  if (characterId !== undefined && current === null) {
    return <p css={errorStyle}>{CHARACTER_EDIT_COPY.notFound}</p>;
  }

  const handleSaved = (saved: Character): void => {
    addToast(
      saved.appearanceNote === null
        ? { type: 'success', message: CHARACTER_EDIT_COPY.saved }
        : {
            type: 'success',
            message: CHARACTER_EDIT_COPY.saved,
            description: saved.appearanceNote,
          },
      3000,
    );
    onSaved();
  };

  const handleSaveError = (caught: Error): void => {
    if (!(caught instanceof RequestError)) {
      setErrors({ form: caught.message });
      return;
    }
    const { problem } = caught;
    switch (problem.code) {
      case 'CHARACTER_NAME_ALREADY_USED':
        setErrors({ name: problem.detail });
        return;
      case 'CHARACTER_PROTAGONIST_ALREADY_EXISTS':
        setErrors({ role: problem.detail });
        return;
      case 'CHARACTER_VERSION_CONFLICT':
        addToast(
          { type: 'error', message: CHARACTER_EDIT_COPY.versionConflict },
          3000,
        );
        void onConflict();
        return;
      default: {
        const fieldError = problem.errors?.[0];
        if (
          fieldError?.field === 'name' ||
          fieldError?.field === 'aliases' ||
          fieldError?.field === 'appearance'
        ) {
          setErrors({ [fieldError.field]: fieldError.reason });
          return;
        }
        setErrors({ form: caught.message });
      }
    }
  };

  const handleChange = (next: CharacterFormState): void => {
    setErrors(clearChangedErrors(errors, state, next));
    setState(next);
  };

  const handleSubmit = (submitted: CharacterFormState): void => {
    if (saveRequest.status === 'loading') return;
    const validation = validateForm(submitted);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;
    void save({
      input: toCharacterInput(submitted),
      onSuccess: handleSaved,
      onError: handleSaveError,
    });
  };

  return (
    <CharacterForm
      state={state}
      onChange={handleChange}
      errors={errors}
      protagonistTaken={protagonistTaken}
      savedAppearance={
        current === null
          ? null
          : {
              text: current.appearance,
              status: current.appearanceStatus,
              note: current.appearanceNote,
            }
      }
      isSaving={saveRequest.status === 'loading'}
      onSubmit={handleSubmit}
    />
  );
};

const pageStyle = css`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  padding: 4px 20px 32px;
  overflow-y: auto;

  & > header {
    flex-shrink: 0;
  }
`;

const backButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;

  img {
    width: 24px;
    height: 24px;
  }
`;

const errorStyle = css`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  color: ${theme.colors.foreground.critical};
  font-size: 14px;
  line-height: 22px;
`;
