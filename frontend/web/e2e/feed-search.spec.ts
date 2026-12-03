import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  MOCK_SCENARIO_HEADER,
  MOCK_SCENARIOS,
} from '../src/mocks/mockScenarios';
import { AUTHENTICATED_STORAGE_STATE } from './auth';
import { setSearchEntryGroup, type SearchEntryGroup } from './searchEntry';

// 검색 모의 API는 앞뒤 공백을 지운 검색어의 글자 수만큼 결과를 준다. "고양이"는 3개, "비 오는 날"은 6개다.
const CAT_QUERY = '고양이';
const CAT_RESULT_COUNT = 3;
const RAINY_QUERY = '비 오는 날';
const RAINY_RESULT_COUNT = 6;
// 결과 목록이 화면보다 길어지도록 결과 14개를 받는 검색어다.
const LONG_QUERY = '가나다라마바사아자차카타파하';
const LONG_RESULT_COUNT = 14;

test.use({
  storageState: AUTHENTICATED_STORAGE_STATE,
  viewport: { width: 430, height: 840 },
});

const getSearchInput = (page: Page): Locator => page.getByRole('searchbox');

const getResultList = (page: Page): Locator =>
  page.getByRole('list', { name: '검색 결과', exact: true });

const getResultLinks = (page: Page): Locator =>
  getResultList(page).getByRole('link');

const getResultCount = (page: Page, count: number): Locator =>
  page.getByText(`검색 결과 ${count}개`, { exact: true });

const getHeaderSearchButton = (page: Page): Locator =>
  page.getByRole('banner').getByRole('button', { name: '검색', exact: true });

const getNavigationButton = (page: Page, name: string): Locator =>
  page.getByRole('navigation').getByRole('button', { name, exact: true });

const getBackButton = (page: Page): Locator =>
  page.getByRole('button', { name: '뒤로가기 아이콘' });

const getFeedScrollContainer = (page: Page): Locator =>
  page.getByRole('list', { name: '피드', exact: true }).locator('..');

const trackSearchRequests = (page: Page): URL[] => {
  const requests: URL[] = [];
  page.on('request', (request): void => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/v1/feeds/search') {
      requests.push(url);
    }
  });
  return requests;
};

const searchFor = async (page: Page, query: string): Promise<void> => {
  await getSearchInput(page).fill(query);
  await getSearchInput(page).press('Enter');
};

const expectResults = async (
  page: Page,
  query: string,
  count: number,
): Promise<void> => {
  // 주소 표기(%20, +)가 아니라 주소에서 읽어낸 검색어 값을 확인한다.
  await expect(page).toHaveURL(
    (url): boolean =>
      url.pathname === '/search' && url.searchParams.get('q') === query,
  );
  await expect(getSearchInput(page)).toHaveValue(query);
  await expect(getResultCount(page, count)).toBeVisible();
  await expect(getResultLinks(page)).toHaveCount(count);
};

// 결과 목록을 감싼 요소 중 실제로 스크롤되는 가장 가까운 요소의 위치를 읽고 쓴다.
const readResultScroll = (page: Page): Promise<number> =>
  getResultList(page).evaluate((list): number => {
    let element: Element | null = list;
    while (element) {
      const { overflowY } = getComputedStyle(element);
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        element.scrollHeight > element.clientHeight
      )
        return element.scrollTop;
      element = element.parentElement;
    }
    return document.scrollingElement?.scrollTop ?? 0;
  });

const expectScrollNear = async (
  read: () => Promise<number>,
  top: number,
): Promise<void> => {
  await expect
    .poll(async (): Promise<number> => Math.abs((await read()) - top))
    .toBeLessThanOrEqual(1);
};

const openSearchFromFeed = async (
  page: Page,
  group: Exclude<SearchEntryGroup, 'pending'>,
): Promise<void> => {
  if (group === 'header') {
    await getHeaderSearchButton(page).click();
  } else {
    await getNavigationButton(page, '검색').click();
  }
  await expect(page).toHaveURL('/search');
};

test('그룹 값을 넣지 않으면 A안으로 피드 헤더에 검색 아이콘을 보여준다', async ({
  page,
}): Promise<void> => {
  await page.goto('/');
  await expect(page.getByRole('article').first()).toBeVisible();

  await expect(getHeaderSearchButton(page)).toBeVisible();
  await expect(getNavigationButton(page, '검색')).toHaveCount(0);
});

test.describe('A안: 피드 헤더의 검색 아이콘', (): void => {
  test.beforeEach(async ({ page }): Promise<void> => {
    await setSearchEntryGroup(page, 'header');
  });

  test('피드 헤더에 검색 아이콘이 보이고 하단 탭에는 검색 탭이 없다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    await expect(page.getByRole('article').first()).toBeVisible();

    await expect(getHeaderSearchButton(page)).toBeVisible();
    await expect(getNavigationButton(page, '검색')).toHaveCount(0);
  });

  test('검색 아이콘으로 검색 화면에 가고 뒤로 가기로 피드의 스크롤 위치를 복구한다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    await expect(page.getByRole('article')).toHaveCount(20);
    const commentButton = page
      .getByRole('article')
      .nth(4)
      .getByRole('button', { name: /^댓글 \d+개$/ });
    await commentButton.scrollIntoViewIfNeeded();
    const readFeedScroll = (): Promise<number> =>
      getFeedScrollContainer(page).evaluate(
        (element): number => element.scrollTop,
      );
    await expect.poll(readFeedScroll).toBeGreaterThan(0);
    const feedScrollTop = await readFeedScroll();

    await openSearchFromFeed(page, 'header');
    await expect(getSearchInput(page)).toBeVisible();
    await getBackButton(page).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('article')).toHaveCount(20);
    await expectScrollNear(readFeedScroll, feedScrollTop);
  });
});

test.describe('B안: 하단 탭의 검색 탭', (): void => {
  test.beforeEach(async ({ page }): Promise<void> => {
    await setSearchEntryGroup(page, 'tab');
  });

  test('하단 탭에 검색 탭이 보이고 피드 헤더에는 검색 아이콘이 없다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    await expect(page.getByRole('article').first()).toBeVisible();

    await expect(getNavigationButton(page, '검색')).toBeVisible();
    await expect(getHeaderSearchButton(page)).toHaveCount(0);
  });

  test('검색 탭으로 검색 화면에 가면 하단 탭에서 검색이 선택되고 홈 탭으로 피드에 돌아간다', async ({
    page,
  }): Promise<void> => {
    await page.goto('/');
    await expect(page.getByRole('article').first()).toBeVisible();

    await openSearchFromFeed(page, 'tab');
    await expect(getSearchInput(page)).toBeVisible();
    await expect(getNavigationButton(page, '검색')).toHaveAttribute(
      'aria-current',
      'page',
    );

    await getNavigationButton(page, '홈').click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('article').first()).toBeVisible();
  });
});

for (const group of ['header', 'tab'] as const) {
  test.describe(`${group === 'header' ? 'A안' : 'B안'} 검색 화면`, (): void => {
    test.beforeEach(async ({ page }): Promise<void> => {
      await setSearchEntryGroup(page, group);
    });

    test('첫 진입 시 추천 태그를 보여주고 태그를 누르면 그 검색어로 검색한다', async ({
      page,
    }): Promise<void> => {
      await page.goto('/');
      await expect(page.getByRole('article').first()).toBeVisible();
      await openSearchFromFeed(page, group);

      await expect(
        page.getByText('이런 말로 찾아보세요', { exact: true }),
      ).toBeVisible();
      // 추천 태그는 무작위로 뽑히므로 화면에 보이는 첫 번째 태그를 누른다.
      const firstTag = page
        .getByRole('list', { name: '추천 검색어', exact: true })
        .getByRole('button')
        .first();
      const tagQuery = await firstTag.innerText();
      await firstTag.click();

      await expectResults(page, tagQuery, tagQuery.trim().length);
    });

    test('검색어를 제출하면 찾는 동안 로딩 스피너를 보여주고 만화 목록을 보여준다', async ({
      page,
    }): Promise<void> => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchSlow,
      });
      await page.goto('/search');

      await searchFor(page, CAT_QUERY);

      await expect(page.getByRole('img', { name: '로딩 중' })).toBeVisible();
      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);
      await expect(page.getByRole('img', { name: '로딩 중' })).toHaveCount(0);
      await expect(getResultLinks(page).first()).toHaveAttribute(
        'href',
        /^\/feeds\/[^/]+$/,
      );
    });

    test('검색 결과가 없으면 결과 없음을 보여준다', async ({
      page,
    }): Promise<void> => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchEmpty,
      });
      await page.goto('/search');

      await searchFor(page, '보라색 우산 든 펭귄');

      await expect(
        page.getByText('맞는 그림을 찾지 못했어요', { exact: true }),
      ).toBeVisible();
      await expect(getResultLinks(page)).toHaveCount(0);
    });

    test('검색이 준비되지 않았으면 오류와 다시 시도를 보여주고 다시 시도하면 같은 검색어로 검색한다', async ({
      page,
    }): Promise<void> => {
      const requests = trackSearchRequests(page);
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchUnavailable,
      });
      await page.goto('/search');

      await searchFor(page, CAT_QUERY);

      await expect(page.getByText(/검색을 준비하고 있습니다/)).toBeVisible();
      const retryButton = page.getByRole('button', {
        name: '다시 시도',
        exact: true,
      });
      await expect(retryButton).toBeVisible();
      const requestCount = requests.length;

      await page.setExtraHTTPHeaders({});
      await retryButton.click();

      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);
      expect(requests).toHaveLength(requestCount + 1);
      expect(requests.at(-1)?.searchParams.get('q')).toBe(CAT_QUERY);
    });

    test('첫 검색이 끝나기 전에 다른 검색어로 검색하면 마지막 검색어의 결과만 남는다', async ({
      page,
    }): Promise<void> => {
      await page.setExtraHTTPHeaders({
        [MOCK_SCENARIO_HEADER]: MOCK_SCENARIOS.feedSearchOutOfOrder,
      });
      await page.goto('/search');
      // 모의 API는 첫 검색의 응답만 늦게 보낸다. 앱이 첫 요청을 취소하면 응답 대신 실패 이벤트로 끝난다.
      const isFirstSearch = (url: string): boolean =>
        new URL(url).searchParams.get('q') === CAT_QUERY;
      const firstSearchSettled = Promise.race([
        page.waitForResponse((response): boolean =>
          isFirstSearch(response.url()),
        ),
        page.waitForEvent('requestfailed', (request): boolean =>
          isFirstSearch(request.url()),
        ),
      ]);

      await searchFor(page, CAT_QUERY);
      await searchFor(page, RAINY_QUERY);
      await expectResults(page, RAINY_QUERY, RAINY_RESULT_COUNT);
      await firstSearchSettled;

      await expectResults(page, RAINY_QUERY, RAINY_RESULT_COUNT);
    });

    test('검색 결과를 누르면 피드 상세로 간다', async ({
      page,
    }): Promise<void> => {
      await page.goto(`/search?q=${encodeURIComponent(CAT_QUERY)}`);
      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);
      const href = await getResultLinks(page).first().getAttribute('href');

      await getResultLinks(page).first().click();

      await expect(page).toHaveURL(href ?? /\/feeds\/[^/]+$/);
      await expect(getBackButton(page)).toBeVisible();
    });

    test('피드 상세에 갔다가 돌아오면 검색어와 결과, 스크롤 위치를 복구한다', async ({
      page,
    }): Promise<void> => {
      await page.goto(`/search?q=${encodeURIComponent(LONG_QUERY)}`);
      await expectResults(page, LONG_QUERY, LONG_RESULT_COUNT);
      const lastResult = getResultLinks(page).last();
      await lastResult.scrollIntoViewIfNeeded();
      await expect
        .poll((): Promise<number> => readResultScroll(page))
        .toBeGreaterThan(0);
      const resultScrollTop = await readResultScroll(page);
      const hrefs = await getResultLinks(page).evaluateAll(
        (links): (string | null)[] =>
          links.map((link): string | null => link.getAttribute('href')),
      );

      await lastResult.click();
      await expect(page).toHaveURL(/\/feeds\/[^/]+$/);
      await getBackButton(page).click();

      await expectResults(page, LONG_QUERY, LONG_RESULT_COUNT);
      expect(
        await getResultLinks(page).evaluateAll((links): (string | null)[] =>
          links.map((link): string | null => link.getAttribute('href')),
        ),
      ).toEqual(hrefs);
      await expectScrollNear(
        (): Promise<number> => readResultScroll(page),
        resultScrollTop,
      );
    });

    test('쿼리 파라미터로 바로 들어오면 그 검색어로 검색하고 검색란을 채운다', async ({
      page,
    }): Promise<void> => {
      const requests = trackSearchRequests(page);

      await page.goto(`/search?q=${encodeURIComponent(RAINY_QUERY)}`);

      await expectResults(page, RAINY_QUERY, RAINY_RESULT_COUNT);
      expect(requests.at(-1)?.searchParams.get('q')).toBe(RAINY_QUERY);
    });

    test('검색을 두 번 한 뒤 뒤로 가면 이전 검색어와 결과로, 앞으로 가면 다음 검색어와 결과로 바뀐다', async ({
      page,
    }): Promise<void> => {
      await page.goto('/search');
      await searchFor(page, CAT_QUERY);
      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);
      await searchFor(page, LONG_QUERY);
      await expectResults(page, LONG_QUERY, LONG_RESULT_COUNT);

      await page.goBack();

      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);

      await page.goForward();

      await expectResults(page, LONG_QUERY, LONG_RESULT_COUNT);
    });

    test('검색어가 50자이면 더 입력해도 글자가 추가되지 않는다', async ({
      page,
    }): Promise<void> => {
      await page.goto('/search');
      const fiftyCharacters = '가'.repeat(50);

      await getSearchInput(page).fill(fiftyCharacters);
      await getSearchInput(page).pressSequentially('나');

      await expect(getSearchInput(page)).toHaveValue(fiftyCharacters);
    });

    test('모바일 키보드에 검색 버튼을 보여준다', async ({
      page,
    }): Promise<void> => {
      await page.goto('/search');

      await expect(getSearchInput(page)).toHaveAttribute(
        'enterkeyhint',
        'search',
      );
    });

    test('Enter를 누르면 검색한다', async ({ page }): Promise<void> => {
      await page.goto('/search');

      await getSearchInput(page).fill(CAT_QUERY);
      await getSearchInput(page).press('Enter');

      await expectResults(page, CAT_QUERY, CAT_RESULT_COUNT);
    });

    test('검색어가 비어 있으면 검색하지 않는다', async ({
      page,
    }): Promise<void> => {
      const requests = trackSearchRequests(page);
      await page.goto('/search');
      await expect(getSearchInput(page)).toBeVisible();

      await getSearchInput(page).press('Enter');

      await expect(page).toHaveURL('/search');
      await expect(
        page.getByText('이런 말로 찾아보세요', { exact: true }),
      ).toBeVisible();
      expect(requests).toHaveLength(0);
    });

    test('검색어가 있을 때 X 버튼을 누르면 검색어가 지워진다', async ({
      page,
    }): Promise<void> => {
      await page.goto('/search');
      await expect(
        page.getByRole('button', { name: '검색어 지우기', exact: true }),
      ).toHaveCount(0);

      await getSearchInput(page).fill(CAT_QUERY);
      await page
        .getByRole('button', { name: '검색어 지우기', exact: true })
        .click();

      await expect(getSearchInput(page)).toHaveValue('');
    });
  });
}
