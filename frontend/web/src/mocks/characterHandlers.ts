import { delay, http, HttpResponse } from 'msw';
import {
  isCharacterRole,
  isCharacter,
  type Character,
  type AppearanceStatus,
  type CharacterInput,
} from '../domain/character/character';
import { isRecord } from '../shared/utils';
import {
  MOCK_MAX_CHARACTER_COUNT,
  MOCK_SEED_CHARACTERS,
} from './characterMockData';

const STORAGE_KEY = 'harudle.mock-characters';

const readCharacters = (): Character[] => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw === null) return [...MOCK_SEED_CHARACTERS];
    const items: unknown = JSON.parse(raw);
    return Array.isArray(items) && items.every(isCharacter)
      ? items
      : [...MOCK_SEED_CHARACTERS];
  } catch {
    return [...MOCK_SEED_CHARACTERS];
  }
};

const writeCharacters = (items: readonly Character[]): void => {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
};

const problem = (
  request: Request,
  status: number,
  code: string,
  detail: string,
  errors?: readonly { field: string; reason: string }[],
): Response =>
  HttpResponse.json(
    {
      type: `urn:harudle:problem:${code}`,
      title: code,
      status,
      detail,
      code,
      instance: new URL(request.url).pathname,
      ...(errors ? { errors } : {}),
    },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

const unauthorized = (request: Request, mutation = false): Response | null => {
  if (request.headers.get('Authorization') !== 'Bearer mock-access-token')
    return problem(request, 401, 'UNAUTHORIZED', '로그인이 필요합니다.');
  if (mutation && request.headers.get('X-XSRF-TOKEN') !== 'mock-csrf-token')
    return problem(request, 403, 'INVALID_CSRF_TOKEN', '다시 시도해 주세요.');
  return null;
};

const isInput = (value: unknown): value is CharacterInput =>
  isRecord(value) &&
  isCharacterRole(value.role) &&
  typeof value.name === 'string' &&
  Array.isArray(value.aliases) &&
  value.aliases.every((alias): boolean => typeof alias === 'string') &&
  (value.appearance === null || typeof value.appearance === 'string');

/** 실제 변환 LLM 대신 몇 가지 대표 입력의 결과를 흉내 낸다. */
const translate = (
  text: string | null,
): { status: AppearanceStatus; note: string | null } => {
  if (text === null || text.trim() === '')
    return { status: 'NONE', note: null };
  if (text.includes('닮') || text.includes('처럼 생김'))
    return {
      status: 'REJECTED',
      note: '실존 인물을 닮게 그리는 요청은 반영할 수 없어요.',
    };
  if (/로고|브랜드|나이키|아디다스|적힌/.test(text))
    return {
      status: 'APPLIED',
      note: '옷의 글자와 로고는 빼고 그려요.',
    };
  if (/주근깨|쌍꺼풀|키|체형/.test(text))
    return {
      status: 'APPLIED',
      note: '얼굴 특징과 체형은 그림에 반영되지 않아요.',
    };
  if (/^[^,]*(착하|귀여|웃음)[^,]*$/.test(text))
    return {
      status: 'REJECTED',
      note: '그림에 반영할 외형이 없어 기본 모습으로 그려요.',
    };
  return { status: 'APPLIED', note: null };
};

const validateInput = (
  request: Request,
  input: CharacterInput,
  others: readonly Character[],
): Response | null => {
  const name = input.name.trim();
  if (input.role === 'PET' && (input.appearance ?? '').trim() === '')
    return problem(
      request,
      400,
      'VALIDATION_ERROR',
      '입력값을 확인해 주세요.',
      [
        {
          field: 'appearance',
          reason: '반려동물은 어떤 동물인지 외형에 적어 주세요.',
        },
      ],
    );
  if (name === '' || [...name].length > 20 || /[<>|,]/.test(name))
    return problem(
      request,
      400,
      'VALIDATION_ERROR',
      '입력값을 확인해 주세요.',
      [
        {
          field: 'name',
          reason: '캐릭터 이름은 1자 이상 20자 이하로 입력해 주세요.',
        },
      ],
    );
  if (
    input.role === 'PROTAGONIST' &&
    others.some((other): boolean => other.role === 'PROTAGONIST')
  )
    return problem(
      request,
      409,
      'CHARACTER_PROTAGONIST_ALREADY_EXISTS',
      '주인공 캐릭터는 한 명만 등록할 수 있습니다.',
    );
  const used = new Set(
    others.flatMap((other): string[] => [other.name, ...other.aliases]),
  );
  // 저장할 때와 같이 공백을 지운 별칭으로 검사한다.
  const aliases = input.aliases.map((alias): string => alias.trim());
  if ([name, ...aliases].some((value): boolean => used.has(value)))
    return problem(
      request,
      409,
      'CHARACTER_NAME_ALREADY_USED',
      '다른 캐릭터가 이미 사용 중인 이름이나 별칭입니다.',
    );
  return null;
};

const toCharacter = (
  input: CharacterInput,
  base: Pick<Character, 'id' | 'version' | 'createdAt'>,
): Character => {
  const appearance = input.appearance?.trim() || null;
  const { status, note } = translate(appearance);
  return {
    ...base,
    role: input.role,
    name: input.name.trim(),
    aliases: input.aliases
      .map((alias): string => alias.trim())
      .filter((alias): boolean => alias !== '' && alias !== input.name.trim()),
    appearance,
    appearanceStatus: status,
    appearanceNote: note,
    updatedAt: new Date().toISOString(),
  };
};

export const characterHandlers = [
  http.get('/api/v1/me/characters', async ({ request }) => {
    await delay(200);
    return unauthorized(request) ?? HttpResponse.json(readCharacters());
  }),

  http.post('/api/v1/me/characters', async ({ request }) => {
    await delay(500);
    const error = unauthorized(request, true);
    if (error) return error;
    const body: unknown = await request.json().catch((): null => null);
    if (!isInput(body))
      return problem(
        request,
        400,
        'VALIDATION_ERROR',
        '입력값을 확인해 주세요.',
      );
    const characters = readCharacters();
    if (characters.length >= MOCK_MAX_CHARACTER_COUNT)
      return problem(
        request,
        409,
        'CHARACTER_LIMIT_EXCEEDED',
        '등록할 수 있는 캐릭터 수를 초과했습니다.',
      );
    const invalid = validateInput(request, body, characters);
    if (invalid) return invalid;
    const now = new Date().toISOString();
    const created = toCharacter(body, {
      id: crypto.randomUUID(),
      version: 0,
      createdAt: now,
    });
    writeCharacters([...characters, created]);
    return HttpResponse.json(created, { status: 201 });
  }),

  http.put(
    '/api/v1/me/characters/:characterId',
    async ({ request, params }) => {
      await delay(500);
      const error = unauthorized(request, true);
      if (error) return error;
      const body: unknown = await request.json().catch((): null => null);
      if (!isInput(body) || !isRecord(body) || typeof body.version !== 'number')
        return problem(
          request,
          400,
          'VALIDATION_ERROR',
          '입력값을 확인해 주세요.',
        );
      const characters = readCharacters();
      const current = characters.find(
        (character): boolean => character.id === params.characterId,
      );
      if (current === undefined)
        return problem(
          request,
          404,
          'CHARACTER_NOT_FOUND',
          '캐릭터를 찾을 수 없습니다.',
        );
      if (current.version !== body.version)
        return problem(
          request,
          409,
          'CHARACTER_VERSION_CONFLICT',
          '캐릭터가 다른 요청에서 먼저 수정되었습니다. 최신 정보를 불러온 뒤 다시 시도해 주세요.',
        );
      const others = characters.filter(
        (character): boolean => character.id !== current.id,
      );
      const invalid = validateInput(request, body, others);
      if (invalid) return invalid;
      const updated = toCharacter(body, {
        id: current.id,
        version: current.version + 1,
        createdAt: current.createdAt,
      });
      writeCharacters(
        characters.map((character): Character =>
          character.id === current.id ? updated : character,
        ),
      );
      return HttpResponse.json(updated);
    },
  ),

  http.delete(
    '/api/v1/me/characters/:characterId',
    async ({ request, params }) => {
      await delay(300);
      const error = unauthorized(request, true);
      if (error) return error;
      const characters = readCharacters();
      if (
        !characters.some(
          (character): boolean => character.id === params.characterId,
        )
      )
        return problem(
          request,
          404,
          'CHARACTER_NOT_FOUND',
          '캐릭터를 찾을 수 없습니다.',
        );
      writeCharacters(
        characters.filter(
          (character): boolean => character.id !== params.characterId,
        ),
      );
      return new HttpResponse(null, { status: 204 });
    },
  ),
];
