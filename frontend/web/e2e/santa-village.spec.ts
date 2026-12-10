import { expect, test, type Page } from '@playwright/test';
import { AUTHENTICATED_STORAGE_STATE } from './auth';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';
import { SANTA_VILLAGE_SCENARIOS } from '../src/events/santa-village/mocks/villageScenarios';

// 목 서버가 심어 둔 마을이다. 내 마을에는 편지가 4통 있다.
const MY_VILLAGE_ID = '5a17a000-0000-4000-8000-000000000001';
const FRIEND_VILLAGE_ID = '5a17a000-0000-4000-8000-000000000002';
const STORY = '올해 겨울에 같이 눈사람 만들고 코코아 마신 날';
const DRAFT_KEY = 'harudle.santa-village-draft';

const villageBuilt = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    (): boolean => {
      const loader = document.querySelector(
        '[aria-label="마을을 불러오는 중"]',
      );
      return (
        loader !== null && getComputedStyle(loader).visibility === 'hidden'
      );
    },
    null,
    { timeout: 90_000 },
  );
};

// 편지함은 편지가 모이는 곳을 눌러 연다. 그 발치에 붙은 편지 수 표시 바로 위를 누른다.
const tapMain = async (page: Page): Promise<void> => {
  const badge = page.locator('.village-badges div').first();
  await expect(badge).toBeVisible();
  const box = await badge.boundingBox();
  if (!box) throw new Error('편지 수 표시를 찾지 못했어요.');
  await page.mouse.click(box.x + box.width / 2, box.y - 40);
};

// 마을 좌표를 화면 좌표로 바꾼다. 장면이 띄워 둔 카메라를 쓴다.
const screenOf = async (
  page: Page,
  x: number,
  z: number,
): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ([px, pz]): { x: number; y: number } => {
      const papercraft: unknown = Reflect.get(window, '__papercraft');
      const camera: unknown =
        typeof papercraft === 'object' && papercraft !== null
          ? Reflect.get(papercraft, 'camera')
          : null;
      if (typeof camera !== 'object' || camera === null)
        throw new Error('장면 카메라가 없어요.');
      const position: unknown = Reflect.get(camera, 'position');
      if (typeof position !== 'object' || position === null)
        throw new Error('카메라 위치가 없어요.');
      const Vector: unknown = Reflect.get(position, 'constructor');
      if (typeof Vector !== 'function')
        throw new Error('벡터를 만들 수 없어요.');
      const point: unknown = Reflect.construct(Vector, [px, 1, pz]);
      const projected: unknown = Reflect.apply(
        Reflect.get(Object(point), 'project'),
        point,
        [camera],
      );
      const canvas = [...document.querySelectorAll('canvas')].sort(
        (a, b): number =>
          b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
      )[0];
      const rect = canvas.getBoundingClientRect();
      const nx = Number(Reflect.get(Object(projected), 'x'));
      const ny = Number(Reflect.get(Object(projected), 'y'));
      return {
        x: rect.left + (nx * 0.5 + 0.5) * rect.width,
        y: rect.top + (-ny * 0.5 + 0.5) * rect.height,
      };
    },
    [x, z],
  );

const writeLetter = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: '네컷만화 편지 쓰기' }).click();
  await page.getByLabel('네컷만화로 만들 이야기').fill(STORY);
  await page.getByLabel('내 이름').fill('유나');
  await page.getByRole('button', { name: '만화 그리기 시작' }).click();
};

const placeSnowman = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: '눈사람', exact: true }).click();
  await page.getByRole('button', { name: '대', exact: true }).click();
  await page.getByRole('button', { name: '여기에 놓기' }).click();
};

const drawing = /산타가 네컷만화를 그리고 있어요|네컷만화를 다 그렸어요/;

// 오르골은 오실레이터로 합성한다. 장면의 종이 소리는 버퍼를 재생하므로 오실레이터만 센다.
const countTones = async (page: Page): Promise<void> =>
  page.addInitScript((): void => {
    const original = AudioScheduledSourceNode.prototype.start;
    let count = 0;
    Reflect.set(window, '__tones', (): number => count);
    AudioScheduledSourceNode.prototype.start = function start(
      this: AudioScheduledSourceNode,
      when?: number,
    ): void {
      if (this instanceof OscillatorNode) count += 1;
      original.call(this, when);
    };
  });

const tones = async (page: Page): Promise<number> =>
  page.evaluate((): number => {
    const read: unknown = Reflect.get(window, '__tones');
    return typeof read === 'function' ? Number(read()) : 0;
  });

test.describe('산타마을', () => {
  test.setTimeout(180_000);
  test.use({ viewport: { width: 390, height: 800 } });

  test('친구는 편지를 쓰고, 마을을 떠나지 않고 가입 창에서 로그인해 쓴 글로 돌아와 조각을 놓아 보낸다', async ({
    page,
  }) => {
    const visited: string[] = [];
    page.on('framenavigated', (frame): void => {
      if (frame === page.mainFrame())
        visited.push(new URL(frame.url()).pathname);
    });
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await writeLetter(page);

    const join = page.getByRole('dialog', { name: '3초 만에 가입하고 보내요' });
    await expect(join).toContainText(
      '계속하면 만 14세 이상이며 이용약관과 개인정보처리방침에 동의하게 돼요',
    );
    await expect(join.getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    await expect(
      join.getByRole('button', { name: 'Google로 계속하기' }),
    ).toBeVisible();
    await expect(
      join.getByRole('button', { name: 'Apple로 계속하기' }),
    ).toBeVisible();
    // 만화 그리기 시작 다음에는 로그인 방법 한 번만 누르면 로그인을 시작한다.
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(
      join.getByRole('button', { name: '약관에 동의하고 계속하기' }),
    ).toHaveCount(0);
    const callback = page.waitForURL('/auth/callback');
    await join.getByRole('button', { name: '카카오로 계속하기' }).click();
    await callback;
    await expect(page).toHaveURL(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await expect(page.getByText(drawing)).toBeVisible();

    await placeSnowman(page);
    const sent = page.getByRole('dialog', { name: '네컷 편지를 보냈어요' });
    await expect(sent).toBeVisible({ timeout: 40_000 });
    await expect(sent.getByRole('img')).toBeVisible();
    await expect(sent).toContainText('연준의 마을에 놓였어요');
    expect(visited).not.toContain('/login');
    expect(
      await page.evaluate(
        (key): string | null => localStorage.getItem(key),
        DRAFT_KEY,
      ),
    ).toBeNull();
  });

  test('약관 동의가 필요한 친구는 돌아오자마자 필수 약관이 수락되고 그 자리에서 이어 간다', async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.agreementRequired,
    });
    const accepted: unknown[] = [];
    page.on('request', (request): void => {
      if (
        new URL(request.url()).pathname === '/api/v1/me/agreements' &&
        request.method() === 'PUT'
      )
        accepted.push(request.postDataJSON());
    });

    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await writeLetter(page);
    await page.getByRole('button', { name: '카카오로 계속하기' }).click();

    await expect(page).toHaveURL(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await expect(page.getByText(drawing)).toBeVisible();
    expect(accepted).toEqual([
      expect.objectContaining({ accepted: true, ageConfirmed: true }),
    ]);
  });

  test('오늘 횟수를 다 쓴 채 로그인하고 돌아오면 안내하고 쓴 글을 내일까지 남긴다', async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders({
      [MOCK_SCENARIO_HEADER]: SANTA_VILLAGE_SCENARIOS.generationLimit,
    });
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await writeLetter(page);
    const callback = page.waitForURL('/auth/callback');
    await page.getByRole('button', { name: '카카오로 계속하기' }).click();
    await callback;
    await expect(page).toHaveURL(`/village/${FRIEND_VILLAGE_ID}`, {
      timeout: 40_000,
    });

    const notice = page.getByRole('dialog', {
      name: '오늘은 네컷만화를 다 만들었어요',
    });
    await expect(notice).toContainText('내일 다시 써 주세요.', {
      timeout: 40_000,
    });
    await expect(notice).toContainText('쓴 글은 내일까지 남겨 둘게요');
    const kept = await page.evaluate(
      (key): string | null => localStorage.getItem(key),
      DRAFT_KEY,
    );
    expect(kept).toContain(STORY);
    expect(kept).toContain('"afterLogin":false');
  });

  test('시점 단추를 누를 때마다 비스듬히, 하늘까지, 내려다보기 시점을 차례로 돈다', async ({
    page,
  }): Promise<void> => {
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);

    const viewButton = page.getByRole('button', { name: '시점 바꾸기' });
    for (const notice of [
      '비스듬히 봐요',
      '하늘까지 봐요',
      '위에서 내려다봐요',
    ]) {
      await viewButton.click();
      await expect(page.getByText(notice)).toBeVisible();
    }
  });

  test('오르골 캐롤 단추는 꺼진 채로 시작하고, 누르면 켜지며 캐롤을 예약한다', async ({
    page,
  }) => {
    await countTones(page);
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);

    const carol = page.getByRole('button', { name: '오르골 캐롤' });
    await expect(carol).toHaveAttribute('aria-pressed', 'false');
    expect(await tones(page)).toBe(0);

    await carol.click();
    await expect(carol).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(async (): Promise<number> => tones(page))
      .toBeGreaterThan(0);
  });

  test('켜 둔 캐롤은 다시 들어오면 켜진 모양이고, 화면을 한 번 누르면 예약한다', async ({
    page,
  }) => {
    await countTones(page);
    await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
    await villageBuilt(page);
    await page.getByRole('button', { name: '오르골 캐롤' }).click();

    await page.reload();
    await villageBuilt(page);
    const carol = page.getByRole('button', { name: '오르골 캐롤' });
    await expect(carol).toHaveAttribute('aria-pressed', 'true');
    // 브라우저는 누르기 전에는 소리를 막으므로 그 전에는 예약하지 않는다.
    expect(await tones(page)).toBe(0);

    await page.mouse.click(40, 400);
    await expect
      .poll(async (): Promise<number> => tones(page))
      .toBeGreaterThan(0);
  });

  test.describe('로그인한 친구', () => {
    test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

    test('오늘 횟수가 0이면 편지지 대신 안내를 보여 준다', async ({ page }) => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: SANTA_VILLAGE_SCENARIOS.generationLimit,
      });
      const usage = page.waitForResponse(
        (response): boolean =>
          new URL(response.url()).pathname === '/api/v1/me/generation-usage',
      );
      await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
      await villageBuilt(page);
      await usage;
      await page.getByRole('button', { name: '네컷만화 편지 쓰기' }).click();

      await expect(
        page.getByRole('dialog', { name: '오늘은 네컷만화를 다 만들었어요' }),
      ).toContainText('내일 다시 써 주세요.');
      await expect(page.getByLabel('네컷만화로 만들 이야기')).toHaveCount(0);
    });

    test('편지지에 오늘 남은 횟수를 보여 준다', async ({ page }) => {
      await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
      await villageBuilt(page);
      await page.getByRole('button', { name: '네컷만화 편지 쓰기' }).click();
      await expect(page.getByText('오늘 3번 더 만들 수 있어요')).toBeVisible();
    });

    test('다른 회원이 이 브라우저에 남긴 글은 편지지에 채우지 않고 지운다', async ({
      page,
    }) => {
      await page.addInitScript(
        ([key, villageId]): void => {
          localStorage.setItem(
            key,
            JSON.stringify({
              villageId,
              memberId: '00000000-0000-4000-8000-0000000000aa',
              draft: {
                senderName: '민호',
                story: '다른 회원이 쓰던 이야기예요',
                idempotencyKey: null,
              },
              afterLogin: false,
              expiresAt: Date.now() + 3_600_000,
            }),
          );
        },
        [DRAFT_KEY, FRIEND_VILLAGE_ID],
      );
      await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
      await villageBuilt(page);
      await page.getByRole('button', { name: '네컷만화 편지 쓰기' }).click();

      await expect(page.getByLabel('네컷만화로 만들 이야기')).toHaveValue('');
      await expect(page.getByLabel('내 이름')).toHaveValue('');
      expect(
        await page.evaluate(
          (key): string | null => localStorage.getItem(key),
          DRAFT_KEY,
        ),
      ).toBeNull();
    });

    test('응답이 끊겨 다시 보내면 처음 보낸 조각만 남고 편지 수는 그대로다', async ({
      page,
    }) => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: SANTA_VILLAGE_SCENARIOS.sendLostOnce,
      });
      await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
      await villageBuilt(page);
      await writeLetter(page);
      await expect(page.getByText(drawing)).toBeVisible();
      await placeSnowman(page);

      await expect(
        page.getByText('산타마을 요청을 처리하지 못했어요.'),
      ).toBeVisible({ timeout: 40_000 });
      await page.getByRole('button', { name: '고양이', exact: true }).click();
      const resent = page.waitForResponse(
        (response): boolean =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.endsWith('/letters'),
      );
      await page.getByRole('button', { name: '여기에 놓기' }).click();
      expect((await resent).status()).toBe(200);
      await expect(
        page.getByRole('dialog', { name: '네컷 편지를 보냈어요' }),
      ).toBeVisible();

      const village: unknown = await page.evaluate(
        async (id): Promise<unknown> =>
          (await fetch(`/api/v1/public/santa-villages/${id}`)).json(),
        FRIEND_VILLAGE_ID,
      );
      expect(village).toMatchObject({ letterCount: 5 });
      expect(village).toMatchObject({
        pieces: expect.arrayContaining([
          expect.objectContaining({ senderName: '유나', kind: 'snowman' }),
        ]),
      });
    });

    test('받아 주지 않는 마을이면 안내 후 편지 쓰기를 끝낸다', async ({
      page,
    }) => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: SANTA_VILLAGE_SCENARIOS.sendBlocked,
      });
      await page.goto(`/village/${FRIEND_VILLAGE_ID}`);
      await villageBuilt(page);
      await writeLetter(page);
      await expect(page.getByText(drawing)).toBeVisible();
      await placeSnowman(page);

      const stopped = page.getByRole('dialog', {
        name: '편지를 보내지 못했어요',
      });
      await expect(stopped).toContainText(
        '지금은 이 마을에 편지를 보낼 수 없어요.',
        { timeout: 40_000 },
      );
      await stopped.getByRole('button', { name: '닫기' }).click();
      await expect(
        page.getByRole('button', { name: '네컷만화 편지 쓰기' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: '여기에 놓기' }),
      ).toHaveCount(0);
    });
  });

  test.describe('마을 주인', () => {
    test.use({ storageState: AUTHENTICATED_STORAGE_STATE });

    test('12월 25일 전에는 봉한 편지만 본다', async ({ page }) => {
      await page.goto(`/village/${MY_VILLAGE_ID}`);
      await villageBuilt(page);
      await tapMain(page);

      const mailbox = page.getByRole('dialog', { name: /편지함 4통/ });
      await expect(mailbox).toBeVisible();
      await expect(mailbox.getByText(/12월 25일에 열려요/)).toBeVisible();
      await expect(
        mailbox.getByRole('button', { name: /하준의 선물 더미/ }),
      ).toBeVisible();
      await expect(mailbox.getByRole('img')).toHaveCount(0);
    });

    test('편지가 열리면 네컷만화를 한 장씩 넘겨 본다', async ({ page }) => {
      await page.goto(`/village/${MY_VILLAGE_ID}?opened`);
      await villageBuilt(page);
      await tapMain(page);

      const mailbox = page.getByRole('dialog', { name: /편지함 4통/ });
      await expect(mailbox.getByRole('img', { name: /네컷만화/ })).toHaveCount(
        4,
      );
      await expect(mailbox.getByText(/12월 25일에 열려요/)).toHaveCount(0);
    });

    test('앱에서 /village/new로 마을을 만든다', async ({ page }) => {
      await page.goto('/village/new?app&fresh');
      await villageBuilt(page);
      await page
        .getByRole('group', { name: '편지가 모이는 곳' })
        .getByRole('button', { name: '눈사람' })
        .click();
      await page.getByRole('button', { name: '이 마을로 시작하기' }).click();

      await expect(page).toHaveURL(`/village/${MY_VILLAGE_ID}`);
      await expect(page.getByText(/마을이 생겼어요/)).toBeVisible();
      await expect(
        page.getByRole('button', { name: '내 마을 공유하기' }),
      ).toBeVisible();
    });

    test('약관 동의가 남은 주인은 동의 단추를 누른 뒤에만 약관을 수락하고 마을을 만든다', async ({
      page,
    }) => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.agreementRequired,
      });
      const accepted: unknown[] = [];
      page.on('request', (request): void => {
        if (
          new URL(request.url()).pathname === '/api/v1/me/agreements' &&
          request.method() === 'PUT'
        )
          accepted.push(request.postDataJSON());
      });

      await page.goto('/village/new?app&fresh');
      await villageBuilt(page);
      const consent = page.getByRole('dialog', {
        name: '약관에 동의하고 마을을 만들어요',
      });
      await expect(consent).toContainText(
        '계속하면 만 14세 이상이며 이용약관과 개인정보처리방침에 동의하게 돼요',
      );
      expect(accepted).toEqual([]);

      await consent
        .getByRole('button', { name: '약관에 동의하고 계속하기' })
        .click();
      await expect(
        page.getByRole('group', { name: '편지가 모이는 곳' }),
      ).toBeVisible({ timeout: 40_000 });
      expect(accepted).toEqual([
        expect.objectContaining({ accepted: true, ageConfirmed: true }),
      ]);
    });

    // 하루들 앱을 흉내 낸다. 받은 요청을 모아 두고, 사진 저장과 공유 창 열기에는 바로 성공으로 답한다.
    const stubApp = (page: Page, features?: string[]): Promise<void> =>
      page.addInitScript((bridgeFeatures?: string[]): void => {
        const sent: unknown[] = [];
        Object.defineProperty(window, '__sentToApp', { value: sent });
        Object.defineProperty(window, 'isHarudleApp', { value: true });
        if (bridgeFeatures)
          Object.defineProperty(window, 'harudleBridgeFeatures', {
            value: bridgeFeatures,
          });
        Object.defineProperty(navigator, 'canShare', { value: undefined });
        Object.defineProperty(window, 'ReactNativeWebView', {
          value: {
            postMessage: (data: string): void => {
              const message: unknown = JSON.parse(data);
              sent.push(message);
              const type: unknown = Reflect.get(Object(message), 'type');
              const reply =
                type === 'image.save'
                  ? { type: 'image.result', payload: { status: 'success' } }
                  : type === 'share.open'
                    ? { type: 'share.result', payload: { status: 'shared' } }
                    : null;
              if (!reply) return;
              window.dispatchEvent(
                new CustomEvent('harudle:message', {
                  detail: { id: Reflect.get(Object(message), 'id'), ...reply },
                }),
              );
            },
          },
        });
      }, features);

    const sentToApp = (page: Page, type: string): Promise<unknown[]> =>
      page.evaluate((wanted): unknown[] => {
        const sent: unknown = Reflect.get(window, '__sentToApp');
        return Array.isArray(sent)
          ? sent.filter(
              (message: unknown): boolean =>
                Reflect.get(Object(message), 'type') === wanted,
            )
          : [];
      }, type);

    const photoUploaded = (page: Page) =>
      page.waitForResponse(
        (response): boolean =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/v1/santa-villages/photos',
      );

    test.describe('공유 창이 없는 앱', () => {
      test.beforeEach(async ({ page }): Promise<void> => {
        await stubApp(page);
      });

      const savedInApp = (page: Page): Promise<unknown[]> =>
        sentToApp(page, 'image.save');

      test('사진으로 공유하면 사진을 올린 주소로 앱 사진첩에 저장하고 스토리 안내를 보여 준다', async ({
        page,
      }) => {
        await page.goto(`/village/${MY_VILLAGE_ID}`);
        await villageBuilt(page);
        await page.getByRole('button', { name: '내 마을 공유하기' }).click();

        const upload = photoUploaded(page);
        await page.getByRole('button', { name: '사진으로 공유' }).click();
        // 목 서버는 photo 부분이 JPEG 파일일 때만 201을 준다. 브라우저는 파일 본문을 Playwright에 보여 주지 않는다.
        const uploaded = await upload;
        expect(uploaded.status()).toBe(201);
        expect(uploaded.request().headers()['content-type']).toMatch(
          /^multipart\/form-data/,
        );

        await expect(
          page.getByText(
            '사진을 저장했어요. 인스타그램에서 스토리로 올려 보세요.',
          ),
        ).toBeVisible();
        expect(await savedInApp(page)).toEqual([
          expect.objectContaining({
            payload: {
              imageUrl:
                'https://cdn.harudle.example/santa-village/photos/mock.jpg',
            },
          }),
        ]);
      });

      test('사진을 올리지 못하면 사진 찍기는 저장했다고 알리지 않고 실패를 알린다', async ({
        page,
      }) => {
        await page.setExtraHTTPHeaders({
          [MOCK_SCENARIO_HEADER]: SANTA_VILLAGE_SCENARIOS.photoUnavailable,
        });
        await page.goto(`/village/${MY_VILLAGE_ID}`);
        await villageBuilt(page);

        const upload = page.waitForResponse(
          (response): boolean =>
            new URL(response.url()).pathname ===
            '/api/v1/santa-villages/photos',
        );
        await page.getByRole('button', { name: '사진 찍기' }).click();
        expect((await upload).status()).toBe(503);

        await expect(
          page.getByText('사진을 저장하지 못했어요. 다시 시도해 주세요.'),
        ).toBeVisible();
        await expect(page.getByText('사진을 저장했어요.')).toHaveCount(0);
        expect(await savedInApp(page)).toEqual([]);
        await expect(
          page.getByRole('button', { name: '사진 찍기' }),
        ).toBeEnabled();
      });

      test('링크 복사 단추 하나만 있고, 소개 없이 마을 주소만 복사한다', async ({
        page,
      }) => {
        await page.addInitScript((): void => {
          const copied: string[] = [];
          Object.defineProperty(window, '__copied', { value: copied });
          Object.defineProperty(navigator, 'clipboard', {
            value: {
              writeText: (text: string): Promise<void> => {
                copied.push(text);
                return Promise.resolve();
              },
            },
          });
        });
        await page.goto(`/village/${MY_VILLAGE_ID}`);
        await villageBuilt(page);
        await page.getByRole('button', { name: '내 마을 공유하기' }).click();

        await expect(
          page.getByRole('button', { name: '링크 공유' }),
        ).toHaveCount(0);
        await page.getByRole('button', { name: '링크 복사' }).click();

        await expect(page.getByText('링크를 복사했어요.')).toBeVisible();
        expect(
          await page.evaluate((): unknown => Reflect.get(window, '__copied')),
        ).toEqual([`http://localhost:5173/village/${MY_VILLAGE_ID}`]);
        expect(await sentToApp(page, 'share.open')).toEqual([]);
      });
    });

    test.describe('공유 창을 여는 앱', () => {
      test.beforeEach(async ({ page }): Promise<void> => {
        await stubApp(page, ['share.open']);
        await page.goto(`/village/${MY_VILLAGE_ID}`);
        await villageBuilt(page);
        await page.getByRole('button', { name: '내 마을 공유하기' }).click();
      });

      test('사진으로 공유하면 사진을 올린 https 주소로 앱 공유 창을 연다', async ({
        page,
      }) => {
        const upload = photoUploaded(page);
        await page.getByRole('button', { name: '사진으로 공유' }).click();
        expect((await upload).status()).toBe(201);

        await expect
          .poll((): Promise<unknown[]> => sentToApp(page, 'share.open'))
          .toEqual([
            expect.objectContaining({
              payload: {
                imageUrl:
                  'https://cdn.harudle.example/santa-village/photos/mock.jpg',
              },
            }),
          ]);
        expect(await sentToApp(page, 'image.save')).toEqual([]);
        await expect(page.getByText(/사진을 저장했어요/)).toHaveCount(0);
      });

      test('링크 공유는 두 줄 소개와 마을 주소로 앱 공유 창을 연다', async ({
        page,
      }) => {
        await expect(
          page.getByRole('button', { name: '링크 복사' }),
        ).toHaveCount(0);
        await page.getByRole('button', { name: '링크 공유' }).click();

        await expect
          .poll((): Promise<unknown[]> => sentToApp(page, 'share.open'))
          .toEqual([
            expect.objectContaining({
              payload: {
                text: '편지 한 통으로 내 마을을 꾸며 주세요\n산타가 네컷만화로 그려서 25일에 전해 줘요',
                url: `http://localhost:5173/village/${MY_VILLAGE_ID}`,
              },
            }),
          ]);
      });
    });

    test('옮기고 돌린 자리는 저장되고 새로고침해도 남는다', async ({
      page,
    }) => {
      await page.goto(`/village/${MY_VILLAGE_ID}`);
      await villageBuilt(page);
      await page.getByRole('button', { name: '마을 편집' }).click();

      // 목 마을의 서아가 놓은 눈사람을 끌어 옮긴다.
      const from = await screenOf(page, -6.92, -1.5);
      await page.mouse.click(from.x, from.y);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let step = 1; step <= 20; step += 1)
        await page.mouse.move(from.x + step * 4, from.y + step * 6);
      await page.mouse.up();
      await page.getByRole('button', { name: '완료' }).click();

      await tapMain(page);
      const turn = page.getByRole('button', { name: '오른쪽으로 돌리기' });
      await turn.click();
      await turn.click();
      await page.getByRole('button', { name: '완료' }).click();

      const patch = page.waitForResponse(
        (response): boolean =>
          response.request().method() === 'PATCH' &&
          new URL(response.url()).pathname === '/api/v1/santa-villages/me',
      );
      await page.getByRole('button', { name: '편집 끝' }).click();
      const saved: unknown = await (await patch).json();
      const sent: unknown = (await patch).request().postDataJSON();
      expect(sent).toMatchObject({
        main: { kind: 'teddy' },
        placements: expect.arrayContaining([
          expect.objectContaining({
            letterId: '5a17a000-0000-4000-8000-000000000101',
          }),
        ]),
      });

      const reloaded = page.waitForResponse(
        (response): boolean =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === '/api/v1/santa-villages/me',
      );
      await page.reload();
      const after: unknown = await (await reloaded).json();
      expect(after).toEqual(saved);
      expect(after).not.toMatchObject({ main: { yaw: 0.22 } });
      expect(after).toMatchObject({
        pieces: expect.not.arrayContaining([
          expect.objectContaining({
            placement: expect.objectContaining({ x: -6.92, z: -1.5 }),
          }),
        ]),
      });
    });
  });
});
