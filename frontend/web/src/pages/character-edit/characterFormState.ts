import {
  CHARACTER_LIMITS,
  type Character,
  type CharacterInput,
  type CharacterRole,
} from '../../domain/character/character';
import { CHARACTER_EDIT_COPY } from './copy';

/** 화면 입력 상태다. 외형은 사용자가 자유롭게 쓴 설명 그대로 둔다. */
export interface CharacterFormState {
  readonly role: CharacterRole;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly appearance: string;
}

export type CharacterFormErrors = Partial<
  Record<'role' | 'name' | 'aliases' | 'appearance' | 'form', string>
>;

const FORBIDDEN_NAME_CHARACTERS = /[<>|,]/;

export const createFormState = (role: CharacterRole): CharacterFormState => ({
  role,
  name: '',
  aliases: [],
  appearance: '',
});

export const formStateFrom = (character: Character): CharacterFormState => ({
  role: character.role,
  name: character.name,
  aliases: character.aliases,
  appearance: character.appearance ?? '',
});

export const toCharacterInput = (
  state: CharacterFormState,
): CharacterInput => ({
  role: state.role,
  name: state.name.trim(),
  aliases: state.aliases,
  appearance: state.appearance.trim() || null,
});

export const validateForm = (
  state: CharacterFormState,
): CharacterFormErrors => {
  const errors: CharacterFormErrors = {};
  const name = state.name.trim();
  const { maxNameLength } = CHARACTER_LIMITS;
  if (name === '') errors.name = CHARACTER_EDIT_COPY.nameRequired;
  else if ([...name].length > maxNameLength)
    errors.name = `이름은 ${maxNameLength}자 이하로 입력해 주세요.`;
  else if (FORBIDDEN_NAME_CHARACTERS.test(name))
    errors.name = CHARACTER_EDIT_COPY.forbiddenCharacters;
  // 별칭을 추가한 뒤 이름을 같은 값으로 바꾼 경우다. 별칭을 추가할 때의 검사와 같은 문구를 쓴다.
  if (name !== '' && state.aliases.includes(name))
    errors.aliases = CHARACTER_EDIT_COPY.aliasDuplicate;
  if (state.role === 'PET' && state.appearance.trim() === '')
    errors.appearance = CHARACTER_EDIT_COPY.petAppearanceRequired;
  return errors;
};

/**
 * 바뀐 입력의 오류를 지운다. 반려동물만 외형이 필수라서 관계를 바꿔도 외형 오류를 지운다.
 * 폼 전체 오류는 어떤 입력을 바꿔도 지운다.
 */
export const clearChangedErrors = (
  errors: CharacterFormErrors,
  previous: CharacterFormState,
  next: CharacterFormState,
): CharacterFormErrors => {
  const cleared: CharacterFormErrors = { ...errors };
  delete cleared.form;
  if (next.role !== previous.role) {
    delete cleared.role;
    delete cleared.appearance;
  }
  if (next.name !== previous.name) delete cleared.name;
  if (next.aliases !== previous.aliases) delete cleared.aliases;
  if (next.appearance !== previous.appearance) delete cleared.appearance;
  return cleared;
};

/** 별칭 하나를 추가한다. 추가할 수 없으면 이유를 돌려준다. */
export const addAlias = (
  aliases: readonly string[],
  rawAlias: string,
  {
    name,
    maxCount,
    maxLength,
  }: { name: string; maxCount: number; maxLength: number },
): { readonly aliases: readonly string[]; readonly error: string | null } => {
  const alias = rawAlias.trim();
  if (alias === '') return { aliases, error: null };
  if (FORBIDDEN_NAME_CHARACTERS.test(alias))
    return { aliases, error: CHARACTER_EDIT_COPY.forbiddenCharacters };
  if ([...alias].length > maxLength)
    return { aliases, error: `별칭은 ${maxLength}자 이하로 입력해 주세요.` };
  if (alias === name.trim() || aliases.includes(alias))
    return { aliases, error: CHARACTER_EDIT_COPY.aliasDuplicate };
  if (aliases.length >= maxCount)
    return { aliases, error: CHARACTER_EDIT_COPY.aliasLimit(maxCount) };
  return { aliases: [...aliases, alias], error: null };
};
