import { css } from '@emotion/react';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import type { Character } from '../../domain/character/character';
import ConfirmModal from '../../shared/ConfirmModal';
import type { ModalHandle } from '../../shared/Modal';
import { useToastContext } from '../../shared/ToastContext';
import { theme } from '../../styles/theme';
import { CHARACTER_EDIT_COPY } from './copy';
import useCharacterDelete from './useCharacterDelete';

interface CharacterDeleteButtonProps {
  readonly characterId: Character['id'];
  readonly listPath: string;
}

const CharacterDeleteButton = ({
  characterId,
  listPath,
}: CharacterDeleteButtonProps) => {
  const navigate = useNavigate();
  const { addToast } = useToastContext();
  const confirmRef = useRef<ModalHandle>(null);
  const { request, reset, execute } = useCharacterDelete({ characterId });

  const handleDeleteClick = (): void => {
    reset();
    confirmRef.current?.open();
  };

  const handleDeleteConfirm = (): void => {
    void execute({
      onSuccess: () => {
        confirmRef.current?.close();
        addToast(
          { type: 'success', message: CHARACTER_EDIT_COPY.deleted },
          2000,
        );
        void navigate(listPath, { replace: true });
      },
    });
  };

  return (
    <>
      <button type="button" css={deleteButtonStyle} onClick={handleDeleteClick}>
        {CHARACTER_EDIT_COPY.delete}
      </button>
      <ConfirmModal
        ref={confirmRef}
        title={CHARACTER_EDIT_COPY.deleteTitle}
        description={CHARACTER_EDIT_COPY.deleteDescription}
        confirmLabel={CHARACTER_EDIT_COPY.deleteConfirm}
        errorMessage={
          request.status === 'error' ? request.error.message : undefined
        }
        isSubmitting={request.status === 'loading'}
        onConfirm={handleDeleteConfirm}
      />
    </>
  );
};

export default CharacterDeleteButton;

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
