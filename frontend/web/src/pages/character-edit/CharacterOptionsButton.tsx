import { css } from '@emotion/react';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import moreIcon from '../../assets/icons/feed-more.svg';
import deleteIcon from '../../assets/icons/delete.svg';
import type { Character } from '../../domain/character/character';
import BottomSheet, { type BottomSheetHandle } from '../../shared/BottomSheet';
import ConfirmModal from '../../shared/ConfirmModal';
import type { ModalHandle } from '../../shared/Modal';
import { useToastContext } from '../../shared/ToastContext';
import { theme } from '../../styles/theme';
import { CHARACTER_EDIT_COPY } from './copy';
import useCharacterDelete from './useCharacterDelete';

interface CharacterOptionsButtonProps {
  readonly characterId: Character['id'];
  readonly listPath: string;
}

const CharacterOptionsButton = ({
  characterId,
  listPath,
}: CharacterOptionsButtonProps) => {
  const navigate = useNavigate();
  const { addToast } = useToastContext();
  const menuRef = useRef<BottomSheetHandle>(null);
  const confirmRef = useRef<ModalHandle>(null);
  const { request, reset, execute } = useCharacterDelete({ characterId });

  const handleDeleteClick = (): void => {
    menuRef.current?.close();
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
      <button
        type="button"
        aria-label={CHARACTER_EDIT_COPY.menuAction}
        css={menuButtonStyle}
        disabled={request.status === 'loading'}
        onClick={() => menuRef.current?.open()}
      >
        <img src={moreIcon} alt="" width={24} height={24} />
      </button>
      <BottomSheet ref={menuRef} title={CHARACTER_EDIT_COPY.menuTitle}>
        <button
          type="button"
          css={actionButtonStyle}
          onClick={handleDeleteClick}
          disabled={request.status === 'loading'}
        >
          <img
            src={deleteIcon}
            alt=""
            aria-hidden="true"
            width={24}
            height={24}
          />
          {CHARACTER_EDIT_COPY.delete}
        </button>
      </BottomSheet>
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

export default CharacterOptionsButton;

const menuButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  background-color: transparent;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const actionButtonStyle = css`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 12px 0;
  border: none;
  background-color: transparent;
  color: ${theme.colors.foreground.critical};
  font-size: 16px;
  line-height: 24px;
  text-align: left;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;
