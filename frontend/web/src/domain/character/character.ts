import { API_BASE_URL, isProblemDetails, RequestError } from '../../shared/api';
import { authFetch, requestCsrfToken } from '../../shared/auth';
import { isRecord } from '../../shared/utils';

export const CHARACTER_ROLES = [
  'PROTAGONIST',
  'FRIEND',
  'FAMILY',
  'PARTNER',
  'COWORKER',
  'PET',
  'OTHER',
] as const;
export type CharacterRole = (typeof CHARACTER_ROLES)[number];

export const CHARACTER_ROLE_LABELS: Readonly<Record<CharacterRole, string>> = {
  PROTAGONIST: '나 (주인공)',
  FRIEND: '친구',
  FAMILY: '가족',
  PARTNER: '연인',
  COWORKER: '동료',
  PET: '반려동물',
  OTHER: '기타',
};

/** 서버의 입력 제한과 같은 값이다. */
export const CHARACTER_LIMITS = {
  maxCharacterCount: 8,
  maxNameLength: 20,
  maxAliasCount: 10,
  maxAppearanceLength: 150,
} as const;

/**
 * 외형 설명의 그림 반영 상태다. APPLIED일 때만 설명을 그림에 쓰고, 나머지는 기본 모습으로 그린다.
 * PENDING은 아직 변환하지 못한 상태이며 다음 저장 때 다시 변환한다.
 */
export type AppearanceStatus = 'NONE' | 'PENDING' | 'APPLIED' | 'REJECTED';

export interface Character {
  readonly id: string;
  readonly role: CharacterRole;
  readonly name: string;
  readonly aliases: readonly string[];
  /** 사용자가 자유롭게 쓴 외형 설명이다. */
  readonly appearance: string | null;
  readonly appearanceStatus: AppearanceStatus;
  /** 설명에서 빠진 내용이나 반영하지 못한 이유다. */
  readonly appearanceNote: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CharacterInput {
  readonly role: CharacterRole;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly appearance: string | null;
}

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

export const isCharacterRole = (value: unknown): value is CharacterRole =>
  CHARACTER_ROLES.some((role): boolean => role === value);

const isAppearanceStatus = (value: unknown): value is AppearanceStatus =>
  value === 'NONE' ||
  value === 'PENDING' ||
  value === 'APPLIED' ||
  value === 'REJECTED';

export const isCharacter = (value: unknown): value is Character =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  value.id.length > 0 &&
  isCharacterRole(value.role) &&
  typeof value.name === 'string' &&
  Array.isArray(value.aliases) &&
  value.aliases.every((alias): boolean => typeof alias === 'string') &&
  isNullableString(value.appearance) &&
  isAppearanceStatus(value.appearanceStatus) &&
  isNullableString(value.appearanceNote) &&
  typeof value.version === 'number' &&
  typeof value.createdAt === 'string' &&
  typeof value.updatedAt === 'string';

const readJson = async (response: Response): Promise<unknown> =>
  response.json().catch((): null => null);

const throwRequestFailure = (data: unknown, fallback: string): never => {
  if (isProblemDetails(data)) throw new RequestError(data);
  throw new Error(fallback);
};

/**
 * CSRF 토큰을 붙여 보낸다. 토큰 복원 중 CSRF 쿠키가 교체된 경우에만 저장 전 거절된 요청을 한 번 재시도한다.
 */
const fetchWithCsrf = async (
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
): Promise<Response> => {
  const send = async (): Promise<Response> => {
    const csrfToken = await requestCsrfToken();
    return authFetch(url, {
      ...init,
      headers: { ...init.headers, 'X-XSRF-TOKEN': csrfToken },
    });
  };
  const response = await send();
  if (response.status !== 403) return response;
  const data = await readJson(response.clone());
  return isProblemDetails(data) && data.code === 'INVALID_CSRF_TOKEN'
    ? send()
    : response;
};

export const getCharacters = async ({
  signal,
}: {
  readonly signal?: AbortSignal;
} = {}): Promise<readonly Character[]> => {
  const response = await authFetch(`${API_BASE_URL}/me/characters`, {
    signal,
  });
  const data = await readJson(response);
  if (!response.ok)
    throwRequestFailure(
      data,
      '캐릭터를 불러오지 못했어요. 다시 시도해 주세요.',
    );
  if (!Array.isArray(data) || !data.every(isCharacter))
    throw new Error('캐릭터 응답이 올바르지 않아요.');
  return data;
};

const sendCharacter = async (
  url: string,
  method: 'POST' | 'PUT',
  body: unknown,
): Promise<Character> => {
  const response = await fetchWithCsrf(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok)
    throwRequestFailure(
      data,
      '캐릭터를 저장하지 못했어요. 다시 시도해 주세요.',
    );
  if (!isCharacter(data)) throw new Error('캐릭터 응답이 올바르지 않아요.');
  return data;
};

export const createCharacter = (input: CharacterInput): Promise<Character> =>
  sendCharacter(`${API_BASE_URL}/me/characters`, 'POST', input);

export const updateCharacter = (
  characterId: string,
  version: number,
  input: CharacterInput,
): Promise<Character> =>
  sendCharacter(
    `${API_BASE_URL}/me/characters/${encodeURIComponent(characterId)}`,
    'PUT',
    { ...input, version },
  );

export const deleteCharacter = async (characterId: string): Promise<void> => {
  const response = await fetchWithCsrf(
    `${API_BASE_URL}/me/characters/${encodeURIComponent(characterId)}`,
    { method: 'DELETE' },
  );
  if (response.status === 204) return;
  throwRequestFailure(
    await readJson(response),
    '캐릭터를 삭제하지 못했어요. 다시 시도해 주세요.',
  );
};

/** 서버의 후보 선정과 같은 규칙으로, 일기에 이름이나 별칭이 나온 캐릭터를 처음 나온 순서로 고른다. */
export const findMentionedCharacters = (
  characters: readonly Character[],
  diaryText: string,
): readonly Character[] =>
  characters
    .map((character): { character: Character; index: number } => {
      const indexes = [character.name, ...character.aliases]
        .map((name): number => diaryText.indexOf(name))
        .filter((index): boolean => index >= 0);
      return {
        character,
        index: indexes.length > 0 ? Math.min(...indexes) : -1,
      };
    })
    .filter(({ index }): boolean => index >= 0)
    .sort((left, right): number => left.index - right.index)
    .map(({ character }): Character => character);
