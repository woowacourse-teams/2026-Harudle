import { css } from '@emotion/react';
import { useState, type FormEvent, type ReactElement } from 'react';
import {
  CHARACTER_LIMITS,
  CHARACTER_ROLE_LABELS,
  CHARACTER_ROLES,
  type AppearanceStatus,
} from '../../domain/character/character';
import ActionButton from '../../shared/ActionButton';
import { theme } from '../../styles/theme';
import {
  addAlias,
  type CharacterFormErrors,
  type CharacterFormState,
} from './characterFormState';
import { CHARACTER_EDIT_COPY } from './copy';

/** 저장된 외형 설명과 그 반영 결과다. 새로 등록하는 캐릭터는 null이다. */
interface SavedAppearance {
  readonly text: string | null;
  readonly status: AppearanceStatus;
  readonly note: string | null;
}

interface Props {
  readonly state: CharacterFormState;
  readonly onChange: (state: CharacterFormState) => void;
  readonly errors: CharacterFormErrors;
  readonly protagonistTaken: boolean;
  readonly savedAppearance: SavedAppearance | null;
  readonly isSaving: boolean;
  readonly onSubmit: (state: CharacterFormState) => void;
}

/** 캐릭터 입력 화면이다. 입력값과 저장은 부모가 관리하고, 이 컴포넌트는 입력과 표시만 맡는다. */
const CharacterForm = ({
  state,
  onChange,
  errors,
  protagonistTaken,
  savedAppearance,
  isSaving,
  onSubmit,
}: Props): ReactElement => {
  const [aliasDraft, setAliasDraft] = useState('');
  const [aliasError, setAliasError] = useState<string | null>(null);
  const set = (patch: Partial<CharacterFormState>): void =>
    onChange({ ...state, ...patch });
  const aliasMessage = aliasError ?? errors.aliases ?? null;
  const appearanceMessage =
    errors.appearance ??
    appearanceNote(savedAppearance, state.appearance.trim());

  /** 입력 중인 별칭을 추가한 상태를 돌려준다. 추가할 수 없으면 오류를 보여 주고 null을 돌려준다. */
  const commitAliasDraft = (): CharacterFormState | null => {
    const result = addAlias(state.aliases, aliasDraft, {
      name: state.name,
      maxCount: CHARACTER_LIMITS.maxAliasCount,
      maxLength: CHARACTER_LIMITS.maxNameLength,
    });
    setAliasError(result.error);
    if (result.error !== null) return null;
    setAliasDraft('');
    if (result.aliases === state.aliases) return state;
    const next = { ...state, aliases: result.aliases };
    onChange(next);
    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    // '추가'를 누르지 않고 저장해도 입력 중인 별칭을 함께 저장한다.
    const submitted = commitAliasDraft();
    if (submitted !== null) onSubmit(submitted);
  };

  return (
    <form css={formStyle} onSubmit={handleSubmit} noValidate>
      {/* 저장 응답을 기다리는 동안 바꾼 입력은 저장되지 않으므로 입력을 막는다. */}
      <fieldset css={inputGroupStyle} disabled={isSaving}>
        <fieldset css={fieldsetStyle}>
          <legend css={[labelStyle, legendStyle]}>
            {CHARACTER_EDIT_COPY.role}
          </legend>
          <div css={tileGridStyle}>
            {CHARACTER_ROLES.map((role): ReactElement => (
              <button
                key={role}
                type="button"
                css={tileStyle(state.role === role)}
                aria-pressed={state.role === role}
                disabled={
                  role === 'PROTAGONIST' &&
                  protagonistTaken &&
                  state.role !== 'PROTAGONIST'
                }
                onClick={(): void => set({ role })}
              >
                {CHARACTER_ROLE_LABELS[role]}
              </button>
            ))}
          </div>
          {(errors.role ??
            (protagonistTaken && state.role !== 'PROTAGONIST')) && (
            <p css={errors.role ? errorTextStyle : helpTextStyle}>
              {errors.role ?? CHARACTER_EDIT_COPY.protagonistTaken}
            </p>
          )}
        </fieldset>

        <div css={fieldStyle}>
          <label htmlFor="character-name" css={labelStyle}>
            {CHARACTER_EDIT_COPY.name}
          </label>
          <input
            id="character-name"
            css={[inputStyle, errors.name && inputErrorStyle]}
            value={state.name}
            maxLength={CHARACTER_LIMITS.maxNameLength}
            placeholder={CHARACTER_EDIT_COPY.namePlaceholder}
            aria-invalid={Boolean(errors.name)}
            aria-describedby="character-name-error"
            onChange={(event): void => set({ name: event.target.value })}
          />
          <div css={fieldFooterStyle}>
            <p id="character-name-error" css={errorTextStyle}>
              {errors.name ?? ''}
            </p>
            <span css={counterStyle}>
              {[...state.name].length}/{CHARACTER_LIMITS.maxNameLength}
            </span>
          </div>
        </div>

        <div css={fieldStyle}>
          <label htmlFor="character-alias" css={labelStyle}>
            {CHARACTER_EDIT_COPY.aliases}
          </label>
          {state.aliases.length > 0 && (
            <ul css={aliasListStyle}>
              {state.aliases.map((alias): ReactElement => (
                <li key={alias} css={aliasChipStyle}>
                  {alias}
                  <button
                    type="button"
                    css={aliasRemoveStyle}
                    aria-label={CHARACTER_EDIT_COPY.aliasRemove(alias)}
                    onClick={(): void =>
                      set({
                        aliases: state.aliases.filter(
                          (item): boolean => item !== alias,
                        ),
                      })
                    }
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div css={aliasInputRowStyle}>
            <input
              id="character-alias"
              css={[inputStyle, aliasMessage !== null && inputErrorStyle]}
              value={aliasDraft}
              placeholder={CHARACTER_EDIT_COPY.aliasPlaceholder}
              aria-invalid={aliasMessage !== null}
              aria-describedby={
                aliasMessage !== null ? 'character-alias-error' : undefined
              }
              onChange={(event): void => {
                setAliasDraft(event.target.value);
                setAliasError(null);
              }}
              onKeyDown={(event): void => {
                // 한글 조합 중 Enter는 글자 확정이므로 별칭으로 추가하지 않는다.
                if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                commitAliasDraft();
              }}
            />
            <button
              type="button"
              css={aliasAddStyle}
              onClick={(): void => {
                commitAliasDraft();
              }}
            >
              {CHARACTER_EDIT_COPY.aliasAdd}
            </button>
          </div>
          {aliasMessage !== null && (
            <p id="character-alias-error" css={errorTextStyle} role="alert">
              {aliasMessage}
            </p>
          )}
        </div>

        <div css={fieldStyle}>
          <label htmlFor="character-appearance" css={labelStyle}>
            {CHARACTER_EDIT_COPY.appearance}
          </label>
          <textarea
            id="character-appearance"
            css={[
              inputStyle,
              textareaStyle,
              errors.appearance && inputErrorStyle,
            ]}
            value={state.appearance}
            maxLength={CHARACTER_LIMITS.maxAppearanceLength}
            placeholder={
              state.role === 'PET'
                ? CHARACTER_EDIT_COPY.petAppearancePlaceholder
                : CHARACTER_EDIT_COPY.appearancePlaceholder
            }
            aria-invalid={Boolean(errors.appearance)}
            aria-describedby={
              appearanceMessage !== null
                ? 'character-appearance-note'
                : undefined
            }
            onChange={(event): void => set({ appearance: event.target.value })}
          />
          <div css={fieldFooterStyle}>
            <p
              id="character-appearance-note"
              css={errors.appearance ? errorTextStyle : helpTextStyle}
            >
              {appearanceMessage ?? ''}
            </p>
            <span css={counterStyle}>
              {[...state.appearance].length}/
              {CHARACTER_LIMITS.maxAppearanceLength}
            </span>
          </div>
        </div>
      </fieldset>

      {errors.form && (
        <p css={errorTextStyle} role="alert">
          {errors.form}
        </p>
      )}
      <ActionButton
        type="submit"
        label={isSaving ? CHARACTER_EDIT_COPY.saving : CHARACTER_EDIT_COPY.save}
        disabled={isSaving}
      />
    </form>
  );
};

export default CharacterForm;

/**
 * 저장된 외형 설명에서 빠진 내용이나 아직 반영하지 못했다는 사실만 알려 준다.
 * 입력을 바꾸면 저장 전까지 보이지 않는다.
 */
const appearanceNote = (
  saved: SavedAppearance | null,
  currentText: string,
): string | null => {
  if (saved === null || (saved.text ?? '') !== currentText) return null;
  if (saved.note !== null) return saved.note;
  return saved.status === 'PENDING'
    ? CHARACTER_EDIT_COPY.appearancePending
    : null;
};

const formStyle = css`
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding-bottom: 8px;
`;

const inputGroupStyle = css`
  display: contents;
`;

const fieldsetStyle = css`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
`;

const legendStyle = css`
  margin-bottom: 10px;
  padding: 0;
`;

const tileGridStyle = css`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
`;

const tileStyle = (selected: boolean) => css`
  min-height: 44px;
  padding: 8px 6px;
  border: ${selected ? 2 : 1}px solid
    ${selected ? theme.colors.stroke.brandSolid : theme.colors.stroke.outline};
  border-radius: 12px;
  background-color: ${
    selected
      ? theme.colors.background.brandWeak
      : theme.colors.background.surface
  };
  color: ${
    selected ? theme.colors.foreground.brand : theme.colors.foreground.neutral
  };
  font-size: 13px;
  font-weight: ${selected ? 600 : 400};
  line-height: 18px;
  word-break: keep-all;
  cursor: pointer;

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  &:focus-visible {
    outline: 3px solid ${theme.colors.stroke.focusRing};
    outline-offset: 1px;
  }
`;

const fieldStyle = css`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const labelStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 14px;
  font-weight: 600;
  line-height: 22px;
`;

const inputStyle = css`
  box-sizing: border-box;
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 8px;
  background-color: ${theme.colors.background.surface};
  color: ${theme.colors.foreground.neutral};
  font-size: 16px;

  &::placeholder {
    color: ${theme.colors.foreground.placeholder};
  }

  &:focus {
    outline: none;
    border-color: ${theme.colors.stroke.brandSolid};
  }
`;

const inputErrorStyle = css`
  border-color: ${theme.colors.stroke.critical};
`;

const textareaStyle = css`
  height: 128px;
  padding: 12px;
  resize: none;
  line-height: 24px;
`;

const fieldFooterStyle = css`
  display: flex;
  justify-content: space-between;
  gap: 8px;
  min-height: 20px;
`;

const counterStyle = css`
  flex-shrink: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  line-height: 20px;
`;

const helpTextStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  line-height: 20px;
  word-break: keep-all;
`;

const errorTextStyle = css`
  margin: 0;
  color: ${theme.colors.foreground.critical};
  font-size: 12px;
  line-height: 20px;
  word-break: keep-all;
`;

const aliasListStyle = css`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const aliasChipStyle = css`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px 4px 12px;
  border-radius: 999px;
  background-color: ${theme.colors.background.brandWeak};
  color: ${theme.colors.foreground.brand};
  font-size: 13px;
  line-height: 20px;
`;

const aliasRemoveStyle = css`
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  background: none;
  color: ${theme.colors.foreground.brand};
  font-size: 16px;
  line-height: 20px;
  cursor: pointer;
`;

const aliasInputRowStyle = css`
  display: flex;
  gap: 8px;
`;

const aliasAddStyle = css`
  flex-shrink: 0;
  height: 44px;
  padding: 0 16px;
  border: 1px solid ${theme.colors.stroke.brandSolid};
  border-radius: 8px;
  background-color: ${theme.colors.background.surface};
  color: ${theme.colors.foreground.brand};
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
`;
