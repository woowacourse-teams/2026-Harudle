import {
  API_BASE_URL,
  isProblemDetails,
  RequestError,
} from '../../../shared/api';
import { getGenerationUsage } from '../../../domain/generationUsage';
import { authFetch } from '../../../shared/auth';
import { SANTA_VILLAGE_COPY } from '../copy';
import {
  fromVillageResponse,
  isLetterAllowance,
  isMailbox,
  isSendLetterResponse,
  isUploadedPhoto,
  isVillageResponse,
  SANTA_VILLAGE_ERROR,
  type Mailbox,
  type MainPiece,
  type SendLetterRequest,
  type SentLetter,
  type UploadedPhoto,
  type Village,
  type VillageId,
  type VillagePatch,
} from './types';

const BASE = `${API_BASE_URL}/santa-villages`;

const failure = async (response: Response): Promise<Error> => {
  const body: unknown = await response.json().catch((): null => null);
  return isProblemDetails(body)
    ? new RequestError(body)
    : new Error(SANTA_VILLAGE_COPY.error.request);
};

const parse = async <T>(
  response: Response,
  guard: (value: unknown) => value is T,
): Promise<T> => {
  if (!response.ok) throw await failure(response);
  const body: unknown = await response.json();
  if (!guard(body)) throw new Error(SANTA_VILLAGE_COPY.error.response);
  return body;
};

const parseVillage = async (response: Response): Promise<Village> =>
  fromVillageResponse(await parse(response, isVillageResponse));

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const isVillageNotFound = (error: unknown): boolean =>
  error instanceof RequestError &&
  error.problem.code === SANTA_VILLAGE_ERROR.NOT_FOUND;

// 공개 마을은 누가 보든 같으므로 로그인한 사람의 토큰도 보내지 않는다.
export const getVillage = async (
  villageId: VillageId,
  signal?: AbortSignal,
): Promise<Village> =>
  parseVillage(
    await fetch(`${API_BASE_URL}/public/santa-villages/${villageId}`, {
      signal,
    }),
  );

export const getMyVillage = async (): Promise<Village | null> => {
  try {
    return await parseVillage(await authFetch(`${BASE}/me`));
  } catch (error: unknown) {
    if (isVillageNotFound(error)) return null;
    throw error;
  }
};

export const createVillage = async (main: MainPiece): Promise<Village> =>
  parseVillage(await authFetch(BASE, json('POST', { main })));

export const updateMyVillage = async (patch: VillagePatch): Promise<Village> =>
  parseVillage(await authFetch(`${BASE}/me`, json('PATCH', patch)));

export const sendLetter = async (
  villageId: VillageId,
  request: SendLetterRequest,
): Promise<SentLetter> => {
  const response = await authFetch(
    `${BASE}/${villageId}/letters`,
    json('POST', request),
  );
  const sent = await parse(response, isSendLetterResponse);
  return { ...sent, created: response.status === 201 };
};

// 다시 보내도 결과가 같은 오류다. 친구가 같은 조각을 다시 놓는 대신 편지 쓰기를 끝낸다.
const FINAL_SEND_ERRORS: ReadonlySet<string> = new Set([
  SANTA_VILLAGE_ERROR.NOT_FOUND,
  SANTA_VILLAGE_ERROR.CLOSED,
  SANTA_VILLAGE_ERROR.FULL,
  SANTA_VILLAGE_ERROR.COMIC_ALREADY_SENT,
  SANTA_VILLAGE_ERROR.OWN_VILLAGE,
  SANTA_VILLAGE_ERROR.BLOCKED,
  'VALIDATION_ERROR',
]);

export const isFinalSendError = (error: unknown): boolean =>
  error instanceof RequestError && FINAL_SEND_ERRORS.has(error.problem.code);

export const isDailyLetterLimit = (error: unknown): boolean =>
  error instanceof RequestError &&
  error.problem.code === SANTA_VILLAGE_ERROR.DAILY_LETTER_LIMIT;

// 오늘 이 마을에 편지를 더 보낼 수 있는지다. 확인하지 못하면 막지 않고, 서버가 보내기에서 막는다.
export const canSendToday = async (villageId: VillageId): Promise<boolean> =>
  authFetch(`${BASE}/${villageId}/letter-allowance`)
    .then((response) => parse(response, isLetterAllowance))
    .then(
      (allowance): boolean => allowance.canSendToday,
      (): boolean => true,
    );

export const getMailbox = async (): Promise<Mailbox> =>
  parse(await authFetch(`${BASE}/me/letters`), isMailbox);

export const markLettersSeen = async (): Promise<void> => {
  const response = await authFetch(`${BASE}/me/letters/seen`, {
    method: 'POST',
  });
  if (!response.ok) throw await failure(response);
};

export const uploadPhoto = async (photo: Blob): Promise<UploadedPhoto> => {
  const body = new FormData();
  body.set('photo', photo, 'santa-village.jpg');
  return parse(
    await authFetch(`${BASE}/photos`, { method: 'POST', body }),
    isUploadedPhoto,
  );
};

// 서버가 알려 준 오류 코드는 이벤트 문구로 바꾸고, 모르는 코드는 서버 문구를 그대로 쓴다.
export const villageErrorMessage = (
  error: unknown,
  fallback: string,
): string => {
  if (!(error instanceof RequestError)) return fallback;
  const known = Object.entries(SANTA_VILLAGE_COPY.error.codes).find(
    ([code]): boolean => code === error.problem.code,
  );
  return known ? known[1] : error.message;
};

// 오늘 더 만들 수 있는 네컷만화 수다. 확인하지 못하면 null이고, 그때는 서버가 생성 요청에서 막는다.
export const remainingToday = async (): Promise<number | null> =>
  getGenerationUsage().then(
    (usage): number => usage.remainingCount,
    (): null => null,
  );
