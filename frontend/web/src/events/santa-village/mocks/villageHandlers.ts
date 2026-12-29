import { delay, http, HttpResponse } from 'msw';
import { getMockCurrentUserProfile } from '../../../mocks/handlers';
import {
  isLetterId,
  isLook,
  isMainKind,
  isPieceKind,
  isSceneryKey,
  PIECE_SIZES,
  SANTA_VILLAGE_ERROR,
  type MainPiece,
  type Placement,
  type SceneryKey,
  type SceneryPlacement,
} from '../api/types';
import { MOCK_SCENARIO_HEADER } from '../../../mocks/mockScenarios';
import {
  CLOSES_AT,
  COMIC_IMAGES,
  letterIdOf,
  mockVillages,
  MY_VILLAGE_ID,
  OPENS_AT,
  saveMockVillages,
  toVillage,
  type MockVillage,
} from './villageMockState';
import { SANTA_VILLAGE_SCENARIOS } from './villageScenarios';

const failure = (request: Request, status: number, code: string): Response =>
  HttpResponse.json(
    {
      type: `urn:harudle:problem:${code}`,
      title: code,
      status,
      detail: '산타마을 요청을 처리하지 못했어요.',
      code,
      instance: new URL(request.url).pathname,
    },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

const unauthorized = (request: Request): Response | null =>
  request.headers.get('Authorization') === 'Bearer mock-access-token'
    ? null
    : failure(request, 401, 'UNAUTHORIZED');

// 개발 서버에서 주소 끝에 ?opened를 붙이면 12월 25일 편지함을, ?fresh를 붙이면 마을이 없는 회원을 본다.
const pageFlag = (name: string): boolean =>
  new URLSearchParams(window.location.search).has(name);

let freshApplied = false;
let lostOnce = false;
const myVillage = (): MockVillage | null => {
  if (pageFlag('fresh') && !freshApplied) {
    freshApplied = true;
    mockVillages.mine = null;
  }
  return mockVillages.mine;
};

const isOpened = (): boolean =>
  pageFlag('opened') || Date.now() >= Date.parse(OPENS_AT);

const findVillage = (villageId: string): MockVillage | null =>
  [mockVillages.mine, mockVillages.friend].find(
    (village): boolean => village?.villageId === villageId,
  ) ?? null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isPlacement = (value: unknown): value is Placement =>
  isRecord(value) &&
  typeof value.x === 'number' &&
  value.x >= -36 &&
  value.x <= 36 &&
  typeof value.z === 'number' &&
  value.z >= -40 &&
  value.z <= 16 &&
  typeof value.yaw === 'number' &&
  Math.abs(value.yaw) <= Math.PI;

const isMainPiece = (value: unknown): value is MainPiece =>
  isRecord(value) &&
  isMainKind(value.kind) &&
  isLook(value.look) &&
  typeof value.yaw === 'number';

const scenarioIs = (request: Request, scenario: string): boolean =>
  request.headers.get(MOCK_SCENARIO_HEADER) === scenario;

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_SCENERY = 32;

// 보낸 key만 덮어쓴 목록을 key 순서로 돌려준다. 형식이 틀리거나 합친 key가 32개를 넘으면 null이다.
const mergeScenery = (
  saved: readonly SceneryPlacement[],
  sent: unknown,
): SceneryPlacement[] | null => {
  if (!Array.isArray(sent) || sent.length > MAX_SCENERY) return null;
  const merged = new Map(
    saved.map((item): [SceneryKey, Placement] => [item.key, item.placement]),
  );
  for (const item of sent) {
    if (
      !isRecord(item) ||
      !isSceneryKey(item.key) ||
      !isPlacement(item.placement)
    )
      return null;
    merged.set(item.key, item.placement);
  }
  if (merged.size > MAX_SCENERY) return null;
  return [...merged.entries()]
    .sort(([a], [b]): number => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, placement]): SceneryPlacement => ({ key, placement }));
};

const seoulDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });

// 서버처럼 한국 시간 달력 하루로 센다.
const sentToday = (village: MockVillage): boolean => {
  const me = getMockCurrentUserProfile().id;
  const today = seoulDay.format(new Date());
  return village.letters.some(
    (letter): boolean =>
      letter.senderId === me &&
      seoulDay.format(new Date(letter.createdAt)) === today,
  );
};

const readJson = async (request: Request): Promise<unknown> =>
  request.json().catch((): null => null);

// 하루들 공용 목보다 앞에 등록한다. 상황 헤더가 없으면 공용 목으로 넘긴다.
export const villageHandlers = [
  http.get(
    '/api/v1/me/generation-usage',
    ({ request }): Response | undefined =>
      scenarioIs(request, SANTA_VILLAGE_SCENARIOS.generationLimit)
        ? HttpResponse.json({
            usageDate: new Date().toISOString().slice(0, 10),
            usedCount: 3,
            limitCount: 3,
            remainingCount: 0,
          })
        : undefined,
  ),

  http.post('/api/v1/diaries', ({ request }): Response | undefined =>
    scenarioIs(request, SANTA_VILLAGE_SCENARIOS.generationLimit)
      ? failure(request, 429, 'DAILY_GENERATION_LIMIT_EXCEEDED')
      : undefined,
  ),

  http.get(
    '/api/v1/public/santa-villages/:villageId',
    async ({ request, params }): Promise<Response> => {
      await delay(300);
      const village = findVillage(String(params.villageId));
      return village
        ? HttpResponse.json(toVillage(village))
        : failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
    },
  ),

  http.get(
    '/api/v1/santa-villages/me',
    async ({ request }): Promise<Response> => {
      await delay(200);
      const denied = unauthorized(request);
      if (denied) return denied;
      const village = myVillage();
      return village
        ? HttpResponse.json(toVillage(village))
        : failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
    },
  ),

  http.post(
    '/api/v1/santa-villages',
    async ({ request }): Promise<Response> => {
      await delay(400);
      const denied = unauthorized(request);
      if (denied) return denied;
      if (myVillage())
        return failure(request, 409, SANTA_VILLAGE_ERROR.ALREADY_EXISTS);
      const body = await readJson(request);
      if (!isRecord(body) || !isMainPiece(body.main))
        return failure(request, 400, 'VALIDATION_ERROR');
      mockVillages.mine = {
        villageId: MY_VILLAGE_ID,
        ownerNickname: getMockCurrentUserProfile().nickname,
        main: body.main,
        letters: [],
      };
      saveMockVillages();
      return HttpResponse.json(toVillage(mockVillages.mine), { status: 201 });
    },
  ),

  http.patch(
    '/api/v1/santa-villages/me',
    async ({ request }): Promise<Response> => {
      await delay(250);
      const denied = unauthorized(request);
      if (denied) return denied;
      const village = myVillage();
      if (!village) return failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
      const body = await readJson(request);
      if (!isRecord(body)) return failure(request, 400, 'VALIDATION_ERROR');
      const placements = Array.isArray(body.placements) ? body.placements : [];
      for (const item of placements) {
        if (
          !isRecord(item) ||
          !isLetterId(item.letterId) ||
          !isPlacement(item.placement)
        )
          return failure(request, 400, 'VALIDATION_ERROR');
        const letterId = item.letterId;
        if (
          !village.letters.some(
            (letter): boolean => letter.letterId === letterId,
          )
        )
          return failure(request, 400, SANTA_VILLAGE_ERROR.LETTER_NOT_FOUND);
      }
      const scenery =
        body.scenery === undefined
          ? undefined
          : mergeScenery(village.scenery ?? [], body.scenery);
      if (scenery === null) return failure(request, 400, 'VALIDATION_ERROR');
      if (body.main !== undefined) {
        if (!isMainPiece(body.main))
          return failure(request, 400, 'VALIDATION_ERROR');
        village.main = body.main;
      }
      for (const item of placements) {
        if (!isRecord(item) || !isPlacement(item.placement)) continue;
        const placement = item.placement;
        const letter = village.letters.find(
          (candidate): boolean => candidate.letterId === item.letterId,
        );
        if (letter) letter.placement = placement;
      }
      if (scenery) village.scenery = scenery;
      saveMockVillages();
      return HttpResponse.json(toVillage(village));
    },
  ),

  http.post(
    '/api/v1/santa-villages/:villageId/letters',
    async ({ request, params }): Promise<Response> => {
      await delay(400);
      const denied = unauthorized(request);
      if (denied) return denied;
      const village = findVillage(String(params.villageId));
      if (!village) return failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
      if (village === mockVillages.mine)
        return failure(request, 403, SANTA_VILLAGE_ERROR.OWN_VILLAGE);
      if (scenarioIs(request, SANTA_VILLAGE_SCENARIOS.sendBlocked))
        return failure(request, 403, SANTA_VILLAGE_ERROR.BLOCKED);
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.senderName !== 'string' ||
        body.senderName.trim().length < 1 ||
        body.senderName.length > 12 ||
        typeof body.generationId !== 'string' ||
        !isRecord(body.piece)
      )
        return failure(request, 400, 'VALIDATION_ERROR');
      const { kind, look, placement, size: requested } = body.piece;
      const size = PIECE_SIZES.find((item): boolean => item === requested);
      if (
        !isPieceKind(kind) ||
        !isLook(look) ||
        !size ||
        !isPlacement(placement)
      )
        return failure(request, 400, 'VALIDATION_ERROR');
      const { generationId, senderName } = body;
      const existing = village.letters.find(
        (letter): boolean => letter.generationId === generationId,
      );
      const respond = (letterId = existing?.letterId): Response => {
        const piece = toVillage(village).pieces.find(
          (candidate): boolean => candidate.letterId === letterId,
        );
        return HttpResponse.json(
          { letterId, piece },
          { status: existing ? 200 : 201 },
        );
      };
      if (existing) return respond();
      if (
        [mockVillages.mine, mockVillages.friend].some((other): boolean =>
          Boolean(
            other?.letters.some(
              (letter): boolean => letter.generationId === generationId,
            ),
          ),
        )
      )
        return failure(request, 409, SANTA_VILLAGE_ERROR.COMIC_ALREADY_SENT);
      if (Date.now() >= Date.parse(CLOSES_AT))
        return failure(request, 409, SANTA_VILLAGE_ERROR.CLOSED);
      if (sentToday(village))
        return failure(request, 409, SANTA_VILLAGE_ERROR.DAILY_LETTER_LIMIT);
      if (village.letters.length >= 300)
        return failure(request, 409, SANTA_VILLAGE_ERROR.FULL);
      const letterId = letterIdOf(1000 + village.letters.length);
      village.letters.push({
        letterId,
        senderName,
        title: `${senderName}의 네컷만화`,
        kind,
        look,
        size,
        placement,
        generationId,
        createdAt: new Date().toISOString(),
        seen: false,
        senderId: getMockCurrentUserProfile().id,
      });
      saveMockVillages();
      if (
        scenarioIs(request, SANTA_VILLAGE_SCENARIOS.sendLostOnce) &&
        !lostOnce
      ) {
        lostOnce = true;
        return failure(request, 503, 'SERVICE_UNAVAILABLE');
      }
      return respond(letterId);
    },
  ),

  http.get(
    '/api/v1/santa-villages/:villageId/letter-allowance',
    async ({ request, params }): Promise<Response> => {
      await delay(150);
      const denied = unauthorized(request);
      if (denied) return denied;
      if (scenarioIs(request, SANTA_VILLAGE_SCENARIOS.letterAllowanceFailure))
        return failure(request, 503, 'SERVICE_UNAVAILABLE');
      const village = findVillage(String(params.villageId));
      return village
        ? HttpResponse.json({ canSendToday: !sentToday(village) })
        : failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
    },
  ),

  http.post(
    '/api/v1/santa-villages/photos',
    async ({ request }): Promise<Response> => {
      await delay(300);
      const denied = unauthorized(request);
      if (denied) return denied;
      if (scenarioIs(request, SANTA_VILLAGE_SCENARIOS.photoUnavailable))
        return failure(request, 503, SANTA_VILLAGE_ERROR.PHOTO_UNAVAILABLE);
      const body = await request.formData().catch((): null => null);
      const photo = body?.get('photo');
      if (
        !(photo instanceof File) ||
        photo.type !== 'image/jpeg' ||
        photo.size > MAX_PHOTO_BYTES
      )
        return failure(request, 400, SANTA_VILLAGE_ERROR.PHOTO_INVALID);
      return HttpResponse.json(
        {
          imageUrl: 'https://cdn.harudle.example/santa-village/photos/mock.jpg',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
        },
        { status: 201 },
      );
    },
  ),

  http.get(
    '/api/v1/santa-villages/me/letters',
    async ({ request }): Promise<Response> => {
      await delay(250);
      const denied = unauthorized(request);
      if (denied) return denied;
      const village = myVillage();
      if (!village) return failure(request, 404, SANTA_VILLAGE_ERROR.NOT_FOUND);
      const opened = isOpened();
      const letters = village.letters
        .map((letter, index) => ({
          letterId: letter.letterId,
          senderName: letter.senderName,
          // 서버처럼 12월 25일 전에는 제목을 보내지 않는다.
          title: opened ? letter.title : null,
          kind: letter.kind,
          look: letter.look,
          isNew: !letter.seen,
          createdAt: letter.createdAt,
          comic: opened
            ? {
                imageUrl: COMIC_IMAGES[index % COMIC_IMAGES.length],
                imageUrlExpiresAt: new Date(
                  Date.now() + 3_600_000,
                ).toISOString(),
              }
            : null,
        }))
        .reverse();
      return HttpResponse.json({ opened, opensAt: OPENS_AT, letters });
    },
  ),

  http.post(
    '/api/v1/santa-villages/me/letters/seen',
    async ({ request }): Promise<Response> => {
      await delay(150);
      const denied = unauthorized(request);
      if (denied) return denied;
      for (const letter of myVillage()?.letters ?? []) letter.seen = true;
      saveMockVillages();
      return new HttpResponse(null, { status: 204 });
    },
  ),
];
