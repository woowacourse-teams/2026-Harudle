import { css } from '@emotion/react';
import { useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import backIcon from '../../assets/icons/back.svg';
import {
  isCharacterRole,
  createCharacter,
  deleteCharacter,
  updateCharacter,
  type Character,
} from '../../domain/character/character';
import useCharacterBook, {
  type CharacterBook,
} from '../../domain/character/useCharacterBook';
import ActionButton from '../../shared/ActionButton';
import ConfirmModal from '../../shared/ConfirmModal';
import LoadingSpinner from '../../shared/LoadingSpinner';
import { type ModalHandle } from '../../shared/Modal';
import PageHeader from '../../shared/PageHeader';
import { useToastContext } from '../../shared/ToastContext';
import { RequestError } from '../../shared/api';
import { theme } from '../../styles/theme';
import CharacterForm from './CharacterForm';
import {
  createFormState,
  formStateFrom,
  toCharacterInput,
  validateForm,
  type CharacterFormErrors,
  type CharacterFormState,
} from './characterFormState';
import { CHARACTER_EDIT_COPY } from './copy';

const LIST_PATH = '/setting/characters';

const CharacterEditPage = () => {
  const { characterId } = useParams();
  const { request, reload } = useCharacterBook();
  const isEdit = characterId !== undefined;

  return (
    <main css={pageStyle}>
      <PageHeader
        left={
          <Link
            to={LIST_PATH}
            aria-label={CHARACTER_EDIT_COPY.back}
            css={backButtonStyle}
          >
            <img src={backIcon} alt="" />
          </Link>
        }
        title={
          isEdit
            ? CHARACTER_EDIT_COPY.editTitle
            : CHARACTER_EDIT_COPY.createTitle
        }
        right={null}
      />
      {request.status === 'success' ? (
        <CharacterEditor
          // 다시 불러오면 최신 값으로 입력 상태를 새로 시작한다.
          key={request.data.characters
            .map((character): string => `${character.id}:${character.version}`)
            .join(',')}
          book={request.data}
          characterId={characterId}
          onConflict={reload}
        />
      ) : request.status === 'error' ? (
        <div css={errorStyle} role="alert">
          <p>{request.error.message}</p>
          <ActionButton
            label={CHARACTER_EDIT_COPY.retry}
            variant="secondary"
            onClick={(): void => void reload()}
          />
        </div>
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
}: {
  readonly book: CharacterBook;
  readonly characterId: string | undefined;
  readonly onConflict: () => Promise<void>;
}): ReactElement => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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
  const requestedRole = searchParams.get('role');
  const [state, setState] = useState<CharacterFormState>(() =>
    current !== null
      ? formStateFrom(current)
      : createFormState(
          isCharacterRole(requestedRole) &&
            !(requestedRole === 'PROTAGONIST' && protagonistTaken)
            ? requestedRole
            : protagonistTaken
              ? 'FRIEND'
              : 'PROTAGONIST',
        ),
  );
  const [errors, setErrors] = useState<CharacterFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteModalRef = useRef<ModalHandle>(null);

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
    void navigate(LIST_PATH);
  };

  const handleSaveError = (caught: unknown): void => {
    if (!(caught instanceof RequestError)) {
      setErrors({
        form:
          caught instanceof Error ? caught.message : CHARACTER_EDIT_COPY.retry,
      });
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

  const handleSubmit = async (): Promise<void> => {
    if (isSaving) return;
    const validation = validateForm(state);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;
    setIsSaving(true);
    try {
      const input = toCharacterInput(state);
      const saved =
        current === null
          ? await createCharacter(input)
          : await updateCharacter(current.id, current.version, input);
      handleSaved(saved);
    } catch (caught: unknown) {
      handleSaveError(caught);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (): Promise<void> => {
    if (current === null || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(undefined);
    try {
      await deleteCharacter(current.id);
      deleteModalRef.current?.close();
      addToast({ type: 'success', message: CHARACTER_EDIT_COPY.deleted }, 2000);
      void navigate(LIST_PATH);
    } catch (caught: unknown) {
      setDeleteError(caught instanceof Error ? caught.message : undefined);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <CharacterForm
        state={state}
        onChange={setState}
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
        isSaving={isSaving}
        onSubmit={(): void => void handleSubmit()}
      />
      {current !== null && (
        <>
          <button
            type="button"
            css={deleteButtonStyle}
            onClick={(): void => deleteModalRef.current?.open()}
          >
            {CHARACTER_EDIT_COPY.delete}
          </button>
          <ConfirmModal
            ref={deleteModalRef}
            title={CHARACTER_EDIT_COPY.deleteTitle}
            description={CHARACTER_EDIT_COPY.deleteDescription}
            confirmLabel={CHARACTER_EDIT_COPY.deleteConfirm}
            errorMessage={deleteError}
            isSubmitting={isDeleting}
            onConfirm={(): void => void handleDelete()}
          />
        </>
      )}
    </>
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

  img {
    width: 24px;
    height: 24px;
  }
`;

const deleteButtonStyle = css`
  flex-shrink: 0;
  width: 100%;
  height: 56px;
  padding: 0 16px;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 16px;
  background-color: transparent;
  color: ${theme.colors.foreground.critical};
  font-size: 15px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;

  &:active {
    background-color: ${theme.colors.background.criticalWeak};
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
