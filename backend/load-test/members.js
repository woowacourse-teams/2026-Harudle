import http from 'k6/http';
import execution from 'k6/execution';
import crypto from 'k6/crypto';
import { check, fail, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const fixture = JSON.parse(open(__ENV.MEMBERS_FILE || './runs/peak/members.json'));
const baseUrl = fixture.baseUrl;
const smoke = __ENV.MODE === 'smoke';
const mixed = __ENV.MODE === 'mixed';
const push = __ENV.MODE === 'push';
// 회원마다 기기 2대까지 만든다. 앞의 1200대는 회원마다 1대, 그 뒤는 같은 회원의 두 번째 기기다.
const pushDevices = push ? Number(__ENV.PUSH_DEVICES) : 0;
const pushBurstSeconds = [60, 180, 300];
const pushBurstAuthors = [0, 1, 2];
const pushSessionCount = 200;
// 게시 직후 같은 피드에 회원 10명이 차례로 댓글을 달고, 댓글마다 다른 회원 5명이 좋아요를 누른다.
// 반응하는 회원은 세션을 받은 앞 200명 안에서 작성자와 겹치지 않게 고른다.
const pushFirstCommenter = 3;
const pushCommentsPerBurst = 10;
const pushLikesPerComment = 5;
const pushFirstLiker = pushFirstCommenter + pushCommentsPerBurst;
const pushReactionInterval = 2;
const pushMaxLikeDigestSeconds = 60;
const smokeMembers = [0, 40, 160, 190];
const expectedVisits = smoke ? 4 : mixed ? 1200 : 200;
const businessRequests = new Counter('business_requests');
const businessFailures = new Rate('business_failures');
const journeySuccess = new Rate('journey_success');
const completedJourneys = new Counter('completed_journeys');
const journeyDuration = new Trend('journey_duration', true);
const visits = new Counter('member_visits');
const generationDuration = new Trend('generation_duration', true);
const generationPollRequests = new Counter('generation_status_requests');
const generationPollFailures = new Rate('generation_status_failures');
const apiDuration = new Trend('ordinary_api_duration', true);
const generationAttempts = new Counter('generation_attempts');
const generationAccepted = new Counter('generation_accepted');
const generationRejected = new Counter('generation_capacity_rejected');
const generationCompleted = new Counter('generation_completed');
const generationFailed = new Counter('generation_failed');
const feedReadRequests = new Counter('feed_read_requests');
const feedReadFailures = new Rate('feed_read_failures');
const feedReadDuration = new Trend('feed_read_duration', true);
const expectedJourneys = smoke
  ? { create_publish: 1, browse: 2, react: 2, records: 2 }
  : { create_publish: 20, browse: 160, react: 60, records: 100 };
const profileReadName = 'GET users/:id/profile';
const expectedProfileReads = mixed ? 960 : expectedJourneys.browse;
const expectedRequests = (smoke ? 28 : 1420) + expectedProfileReads;
const profileReadMetrics = {
  [`business_requests{api:${profileReadName}}`]: [`count==${expectedProfileReads}`],
  [`business_failures{api:${profileReadName}}`]: [],
  [`http_req_duration{kind:business,name:${profileReadName}}`]: [],
};
const apiNames = [
  'GET generation-usage', 'POST load-test diaries', 'POST feeds', 'GET feeds/:id',
  'GET categories', 'GET feeds latest', 'GET feeds next', 'GET feeds popular',
  'GET comments', 'POST comments', 'PUT like', 'GET diaries month', 'GET diaries/:id',
];

if (!/^https:\/\/dev\.harudle\.com$|^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)(:\d+)?$/.test(baseUrl)) {
  throw new Error('Only the dev or local origin is allowed');
}
const memberCount = mixed || push ? 1200 : 200;
if (![2, 3].includes(fixture.version) || (fixture.version === 3 && !fixture.runName)
  || fixture.members.length !== memberCount || new Set(fixture.members.map((member) => member.id)).size !== memberCount) {
  throw new Error(`A prepared test run with ${memberCount} distinct members is required`);
}
if (__ENV.MODE && !['smoke', 'peak', 'mixed', 'push'].includes(__ENV.MODE)) {
  throw new Error('MODE must be smoke, peak, mixed or push');
}
if (push && (!Number.isInteger(pushDevices) || pushDevices < pushSessionCount || pushDevices > memberCount * 2)) {
  throw new Error(`PUSH_DEVICES must be an integer from ${pushSessionCount} to ${memberCount * 2}`);
}
const pushRegistered = new Counter('push_registered');
const pushPublished = new Counter('push_published');
const pushCommented = new Counter('push_commented');
const pushLiked = new Counter('push_liked');
const pushApiRequests = new Counter('push_api_requests');
const pushApiFailures = new Rate('push_api_failures');
const pushApiDuration = new Trend('push_api_duration', true);
const pushApiNames = ['GET feeds latest', 'GET feeds/:id', 'POST feeds', 'POST feeds/:id/comments',
  'PUT feeds/:id/like'];
const pushPhaseNames = ['GET feeds latest', 'GET feeds/:id'];

const pushOptions = {
  scenarios: {
    push_background: {
      executor: 'constant-arrival-rate', rate: 5, timeUnit: '1s', duration: '8m',
      preAllocatedVUs: 20, maxVUs: 100, gracefulStop: '30s', exec: 'pushBackground',
    },
    ...Object.fromEntries(pushBurstSeconds.map((seconds, burst) => [`push_burst_${burst + 1}`, {
      executor: 'per-vu-iterations', vus: 1, iterations: 1, startTime: `${seconds}s`,
      maxDuration: '2m', exec: 'pushPublish',
    }])),
  },
  setupTimeout: '40m',
  thresholds: {
    push_registered: [`count==${pushDevices}`],
    push_published: [`count==${pushBurstSeconds.length}`],
    push_commented: [`count==${pushBurstSeconds.length * pushCommentsPerBurst}`],
    push_liked: [`count==${pushBurstSeconds.length * pushCommentsPerBurst * pushLikesPerComment}`],
    push_api_failures: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '30s' }],
    dropped_iterations: ['count==0'],
    // 댓글과 좋아요 쓰기는 게시 직후에만 보내므로 phase 비교는 같은 읽기 요청끼리 한다.
    ...Object.fromEntries(pushPhaseNames.flatMap((name) => ['quiet', 'push'].map((phase) => [
      `push_api_duration{name:${name},phase:${phase}}`, [],
    ]))),
    ...Object.fromEntries(pushApiNames.flatMap((name) => [
      [`push_api_duration{name:${name}}`, []],
      [`push_api_failures{name:${name}}`, []],
    ])),
  },
};

export const options = push ? {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'count'],
  ...pushOptions,
} : {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'count'],
  scenarios: smoke ? {
    members: { executor: 'shared-iterations', vus: 4, iterations: 4, maxDuration: '2m', exec: 'memberVisit' },
  } : mixed ? {
    members: {
      executor: 'constant-arrival-rate', rate: 80, timeUnit: '1m', duration: '15m',
      preAllocatedVUs: 30, maxVUs: 120, gracefulStop: '90s', exec: 'memberVisit',
    },
    feed_read_10: {
      executor: 'constant-arrival-rate', rate: 10, timeUnit: '1s', duration: '5m',
      preAllocatedVUs: 30, maxVUs: 200, gracefulStop: '30s', exec: 'feedRead',
    },
    feed_read_20: {
      executor: 'constant-arrival-rate', rate: 20, timeUnit: '1s', duration: '10m', startTime: '5m',
      preAllocatedVUs: 50, maxVUs: 400, gracefulStop: '30s', exec: 'feedRead',
    },
  } : {
    members: {
      executor: 'constant-arrival-rate', rate: 40, timeUnit: '1m', duration: '5m',
      preAllocatedVUs: 20, maxVUs: 60, gracefulStop: '90s', exec: 'memberVisit',
    },
  },
  setupTimeout: mixed ? '30m' : '10m',
  thresholds: mixed ? {
    ...profileReadMetrics,
    member_visits: ['count==1200'],
    business_failures: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '30s' }],
    journey_success: ['rate==1'],
    generation_attempts: ['count==120'],
    generation_failed: ['count==0'],
    generation_status_failures: ['rate<0.01'],
    dropped_iterations: ['count==0'],
    'feed_read_requests{stage:10}': ['count==3000'],
    'feed_read_requests{stage:20}': ['count==12000'],
    'feed_read_failures{stage:10}': [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '30s' }],
    'feed_read_failures{stage:20}': [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '5m30s' }],
    'feed_read_duration{stage:10}': [],
    'feed_read_duration{stage:20}': [],
  } : {
    ...profileReadMetrics,
    business_requests: [`count==${expectedRequests}`],
    member_visits: [`count==${expectedVisits}`],
    business_failures: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '30s' }],
    journey_success: ['rate==1'],
    completed_journeys: [`count==${smoke ? 7 : 340}`],
    ordinary_api_duration: ['p(95)<1000'],
    generation_duration: ['min>=30000', 'p(95)<45000'],
    generation_status_failures: ['rate<0.01'],
    ...(smoke ? {} : { dropped_iterations: ['count==0'] }),
    ...Object.fromEntries(Object.entries(expectedJourneys).flatMap(([name, count]) => [
      [`completed_journeys{journey:${name}}`, [`count==${count}`]],
      [`journey_duration{journey:${name}}`, []],
    ])),
    ...Object.fromEntries(apiNames.flatMap((name) => [
      [`http_req_duration{kind:business,name:${name}}`, []],
      [`business_requests{api:${name}}`, []],
      [`business_failures{api:${name}}`, []],
    ])),
  },
};

function requireValue(condition, label) {
  if (!check(condition, { [label]: (value) => value })) fail(label);
}

function json(response, label) {
  try { return response.json(); } catch (_) { fail(`${label}: invalid JSON (HTTP ${response.status})`); }
}

function setupRequest(method, path, payload, options = {}, name = `${method} ${path}`) {
  const response = http.request(method, `${baseUrl}${path}`, payload, {
    ...options, redirects: 0, timeout: '15s', tags: { kind: 'setup', name },
  });
  requireValue(response.status === 200, `${method} ${path}: HTTP 200`);
  return json(response, path);
}

function requireToday() {
  const koreaToday = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  requireValue(fixture.date === koreaToday, 'fixture uses today in Asia/Seoul; prepare a fresh run');
}

function hmacHex(message) {
  return crypto.hmac('sha256', fixture.cleanupKey, message, 'hex');
}

// ec2.py push-tokens가 DB에 넣은 두 번째 기기 토큰과 같은 값이다.
function pushRefreshToken(memberIndex, slot) {
  return slot === 0 ? fixture.members[memberIndex].refreshToken
    : hmacHex(`push-device-${fixture.runId}-${memberIndex}`);
}

function pushDeviceId(device) {
  const hex = hmacHex(`push-device-id-${fixture.runId}-${device}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function login(jar, refreshToken) {
  jar.clear(baseUrl);
  jar.set(baseUrl, 'refresh_token', refreshToken, { path: '/api/v1/auth', secure: baseUrl.startsWith('https:') });
  const csrf = setupRequest('GET', '/api/v1/auth/csrf');
  requireValue(typeof csrf.token === 'string' && csrf.token.length > 0, 'CSRF token issued');
  const token = setupRequest('POST', '/api/v1/auth/refresh', null, { headers: { 'X-XSRF-TOKEN': csrf.token } });
  requireValue(token.tokenType === 'Bearer' && !!token.accessToken, 'real Bearer token issued');
  return { accessToken: token.accessToken, csrfToken: csrf.token, expiresAt: Date.now() + token.expiresIn * 1000 };
}

// 기기를 하나라도 등록하기 전에 서버가 FCM 대신 가짜 발송기를 쓰는지 확인한다.
// 새 피드 알림은 dev 실제 사용자 기기에도 가므로 fcm이면 팀원에게 알림이 간다.
function requireFakePushSender(session) {
  const stub = setupRequest('GET', '/api/v1/load-test/ai-stub', null, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  requireValue(stub.environment === 'dev' && stub.pushEnabled === true && stub.pushSender === 'fake',
    'dev backend uses the fake push sender with push enabled');
  // 기본 10분 묶음은 시험이 끝난 뒤에 닫혀 좋아요 알림 결과를 볼 수 없다.
  requireValue(Number.isInteger(stub.likeDigestWindowSeconds) && stub.likeDigestWindowSeconds > 0
    && stub.likeDigestWindowSeconds <= pushMaxLikeDigestSeconds,
  `dev backend closes like digests within ${pushMaxLikeDigestSeconds}s`);
}

// 기기마다 refresh로 새 세션을 만들고 그 세션에 기기를 등록한다.
// 배경 요청과 게시에 쓸 앞 회원 200명의 세션은 토큰 만료를 늦추려고 마지막에 만든다.
function pushSetup() {
  requireToday();
  const jar = http.cookieJar();
  const sessions = {};
  for (let device = pushDevices - 1; device >= 0; device -= 1) {
    const memberIndex = device % memberCount;
    const slot = Math.floor(device / memberCount);
    const session = login(jar, pushRefreshToken(memberIndex, slot));
    if (device === pushDevices - 1) requireFakePushSender(session);
    const registration = setupRequest('PUT', `/api/v1/me/push-registrations/${pushDeviceId(device)}`,
      JSON.stringify({ fid: `load-test-${fixture.runId}-${device}`, stateVersion: 0 }), {
        headers: {
          Authorization: `Bearer ${session.accessToken}`, 'X-XSRF-TOKEN': session.csrfToken,
          'Content-Type': 'application/json',
        },
      }, 'PUT push-registrations/:deviceId');
    requireValue(!!registration.id && Number.isInteger(registration.stateVersion), 'test device registered');
    pushRegistered.add(1);
    if (device < pushSessionCount) sessions[memberIndex] = session;
  }
  jar.clear(baseUrl);
  const headers = { Authorization: `Bearer ${sessions[0].accessToken}`, 'X-XSRF-TOKEN': sessions[0].csrfToken };
  const me = setupRequest('GET', '/api/v1/me', null, { headers });
  requireValue(me.id === fixture.members[0].id && me.role === 'USER', 'authenticated as the expected test member');
  const category = setupRequest('GET', '/api/v1/categories', null, { headers })
    .find((item) => item.name === fixture.categoryName);
  requireValue(!!category, 'run-specific active category exists');
  requireValue(Object.values(sessions).every((session) => session.expiresAt > Date.now() + 600000),
    'tokens remain valid through the full run');
  return { sessions, categoryId: category.id, startedAt: Date.now() };
}

export function setup() {
  if (push) return pushSetup();
  requireToday();
  const indexes = smoke ? smokeMembers : fixture.members.map((_, index) => index);
  const sessions = {};
  const jar = http.cookieJar();
  let categoryId;
  for (const index of indexes) {
    const member = fixture.members[index];
    const session = login(jar, member.refreshToken);
    const headers = { Authorization: `Bearer ${session.accessToken}`, 'X-XSRF-TOKEN': session.csrfToken };
    const me = setupRequest('GET', '/api/v1/me', null, { headers });
    requireValue(me.id === member.id && me.role === 'USER', 'authenticated as the expected test member');
    if (categoryId === undefined) {
      const stub = setupRequest('GET', '/api/v1/load-test/ai-stub', null, { headers });
      requireValue(stub.environment === 'dev' && stub.delayMs === 30000 && stub.storage === 'real'
        && stub.output === 'test-image', 'dev AI Stub uses the fixed test image at 30 seconds');
      requireValue(stub.execution === 'db-queue', 'load tests use the DB queue worker');
      const categories = setupRequest('GET', '/api/v1/categories', null, { headers });
      const category = categories.find((item) => item.name === fixture.categoryName);
      requireValue(!!category, 'run-specific active category exists');
      categoryId = category.id;
      const page = setupRequest('GET', `/api/v1/feeds?sort=LATEST&size=20&categoryId=${categoryId}`, null, { headers });
      requireValue(page.items.length === 20 && page.hasNext && !!page.nextCursor, 'seeded feeds support pagination');
    }
    sessions[index] = session;
  }
  const remainingMs = mixed ? 1080000 : 450000;
  requireValue(Object.values(sessions).every((session) => session.expiresAt > Date.now() + remainingMs), 'tokens remain valid through the full run');
  jar.clear(baseUrl);
  return { sessions, categoryId };
}

function warnSlowResponse(response, name) {
  const responseTraceId = response.headers?.['X-Trace-Id'] || '';
  const traceId = /^[0-9a-f]{32}$/i.test(responseTraceId) ? responseTraceId : 'unavailable';
  if (response.timings.duration >= 1000) {
    // Keep slow-request evidence without logging URLs, bodies, cookies or tokens.
    const phases = ['blocked', 'connecting', 'tls_handshaking', 'sending', 'waiting', 'receiving'];
    const timing = phases.map((phase) => {
      const value = response.timings[phase];
      return `${phase}Ms=${Number.isFinite(value) && value >= 0 ? value : 'unavailable'}`;
    }).join(', ');
    console.warn(`${name}: slow response HTTP ${response.status}, durationMs=${response.timings.duration}, ${timing}, traceId=${traceId}`);
  }
  return traceId;
}

function request(session, method, path, payload, name, expectedStatus = 200, extraHeaders = {}, allowCapacity = false) {
  const response = http.request(method, `${baseUrl}${path}`, payload === null ? null : JSON.stringify(payload), {
    headers: {
      Authorization: `Bearer ${session.accessToken}`, 'X-XSRF-TOKEN': session.csrfToken,
      'Content-Type': 'application/json', ...extraHeaders,
    },
    cookies: { 'XSRF-TOKEN': { value: session.csrfToken, replace: true } },
    timeout: '15s', redirects: 0,
    tags: { kind: 'business', name },
    ...(allowCapacity ? { responseCallback: http.expectedStatuses(202, 503) } : {}),
  });
  businessRequests.add(1, { api: name });
  let capacityRejected = false;
  if (allowCapacity && response.status === 503) {
    try { capacityRejected = response.json().code === 'GENERATION_CAPACITY_EXCEEDED'; } catch (_) { /* Unexpected response. */ }
  }
  const success = response.status === expectedStatus || capacityRejected;
  businessFailures.add(!success, { api: name });
  apiDuration.add(response.timings.duration);
  const traceId = warnSlowResponse(response, name);
  if (!success) {
    let errorCode = 'unknown';
    try { errorCode = response.json().code || 'unknown'; } catch (_) { /* No response body is logged. */ }
    console.error(`${name}: received HTTP ${response.status}, code=${errorCode}, traceId=${traceId}`);
  }
  requireValue(success, `${name}: HTTP ${expectedStatus}`);
  if (capacityRejected) return null;
  return json(response, name);
}

function waitForGeneration(session, diary, startedAt) {
  const deadline = startedAt + 75000;
  while (Date.now() < deadline) {
    const response = http.request('GET', `${baseUrl}/api/v1/diary-generations/${diary.generation.id}`, null, {
      headers: { Authorization: `Bearer ${session.accessToken}` }, redirects: 0,
      timeout: `${Math.max(1, Math.min(15000, deadline - Date.now()))}ms`,
      tags: { kind: 'generation_poll', name: 'GET generation status' },
    });
    generationPollRequests.add(1);
    generationPollFailures.add(response.status !== 200);
    requireValue(response.status === 200, 'generation status: HTTP 200');
    const generation = json(response, 'generation status');
    requireValue(generation.id === diary.generation.id,
      'generation status belongs to the accepted job');
    if (generation.status === 'SUCCEEDED') {
      requireValue(generation.diaryId === diary.id, 'completed generation belongs to the accepted diary');
      generationDuration.add(Date.now() - startedAt);
      return generation;
    }
    requireValue(['PENDING', 'PROCESSING'].includes(generation.status),
      'generation has not failed');
    const remaining = deadline - Date.now();
    if (remaining > 0) sleep(Math.min(1, remaining / 1000));
  }
  fail('generation did not finish within 75 seconds');
}

function journey(name, action) {
  const startedAt = Date.now();
  try {
    const outcome = action();
    if (outcome === 'capacity_rejected') return;
    completedJourneys.add(1, { journey: name });
    journeyDuration.add(Date.now() - startedAt, { journey: name });
    journeySuccess.add(true, { journey: name });
  } catch (error) {
    journeySuccess.add(false, { journey: name });
    // Log only check names, never responses, cookies or tokens.
    console.error(`${name}: ${error.message}`);
  }
}

export function memberVisit(data) {
  const iteration = execution.scenario.iterationInTest;
  // At 5m, the arrival timer can win against the executor's duration cancellation.
  // Skip that boundary slot before accessing an account or sending any requests.
  if (!smoke && iteration === expectedVisits) return;
  if (iteration >= expectedVisits) fail('Unexpected extra visit');
  // 73 and 200 are coprime: every member visits once, with roles spread over time.
  const index = smoke ? smokeMembers[iteration] : (iteration * 73) % memberCount;
  const roleIndex = index % 200;
  const member = fixture.members[index];
  const session = data.sessions[index];
  const jar = http.cookieJar();
  jar.clear(baseUrl);
  jar.set(baseUrl, 'XSRF-TOKEN', session.csrfToken, { path: '/api/v1', secure: baseUrl.startsWith('https:') });
  requireValue(jar.cookiesForURL(`${baseUrl}/api/v1/feeds`)['XSRF-TOKEN']?.[0] === session.csrfToken, 'member CSRF cookie is installed');
  visits.add(1);

  if (roleIndex < 20) journey('create_publish', () => {
    const usage = request(session, 'GET', '/api/v1/me/generation-usage', null, 'GET generation-usage');
    requireValue(usage.remainingCount > 0, 'generation quota remains');
    const startedAt = Date.now();
    if (mixed) generationAttempts.add(1);
    let diary;
    try {
      diary = request(session, 'POST', '/api/v1/load-test/diaries', {
        diaryDate: fixture.date, sourceText: `부하 테스트 ${fixture.runId}. 오늘 팀원과 개발하고 산책했다.`,
      }, 'POST load-test diaries', 202, { 'Idempotency-Key': member.idempotencyKey }, mixed);
      if (diary === null) {
        generationRejected.add(1);
        return 'capacity_rejected';
      }
      requireValue(!!diary.id && !!diary.generation.id && diary.generation.status === 'PENDING',
        'new load-test diary is queued');
      if (mixed) generationAccepted.add(1);
      waitForGeneration(session, diary, startedAt);
      if (mixed) generationCompleted.add(1);
    } catch (error) {
      if (mixed) generationFailed.add(1);
      throw error;
    }
    const feed = request(session, 'POST', '/api/v1/feeds', { diaryId: diary.id, categoryId: data.categoryId }, 'POST feeds', 201);
    const detail = request(session, 'GET', `/api/v1/feeds/${feed.id}`, null, 'GET feeds/:id');
    requireValue(detail.id === feed.id && detail.isMine === true, 'created feed is visible to its author');
  });

  if (roleIndex >= 20 && roleIndex < 180) journey('browse', () => {
    const categories = request(session, 'GET', '/api/v1/categories', null, 'GET categories');
    requireValue(categories.some((category) => category.id === data.categoryId), 'test category is active');
    const query = `size=20&categoryId=${data.categoryId}`;
    const first = request(session, 'GET', `/api/v1/feeds?sort=LATEST&${query}`, null, 'GET feeds latest');
    requireValue(first.items.length === 20 && first.hasNext && !!first.nextCursor, 'latest page has a next cursor');
    const next = request(session, 'GET', `/api/v1/feeds?sort=LATEST&${query}&cursor=${encodeURIComponent(first.nextCursor)}`, null, 'GET feeds next');
    requireValue(next.items.length > 0 && !next.items.some((item) => first.items.some((prior) => prior.id === item.id)), 'cursor moves to another page');
    const popular = request(session, 'GET', `/api/v1/feeds?sort=POPULAR&${query}`, null, 'GET feeds popular');
    requireValue(popular.items.length > 0, 'popular page is populated');
    const chosen = popular.items[index % popular.items.length];
    const detail = request(session, 'GET', `/api/v1/feeds/${chosen.id}`, null, 'GET feeds/:id');
    requireValue(detail.id === chosen.id, 'selected feed detail matches');
    const authorId = detail.author?.id;
    requireValue(typeof authorId === 'string' && authorId.length > 0, 'selected feed has an author');
    const profile = request(session, 'GET', `/api/v1/users/${authorId}/profile`, null, profileReadName);
    requireValue(
      profile?.id === authorId
        && Number.isSafeInteger(profile.followerCount) && profile.followerCount >= 0
        && Number.isSafeInteger(profile.followingCount) && profile.followingCount >= 0,
      'profile matches the author and includes follow counts',
    );
  });

  if (roleIndex >= 140) journey('react', () => {
    const feedId = fixture.members[(index + 50) % memberCount].feedId;
    request(session, 'GET', `/api/v1/feeds/${feedId}`, null, 'GET feeds/:id');
    const comments = request(session, 'GET', `/api/v1/feeds/${feedId}/comments`, null, 'GET comments');
    requireValue(Array.isArray(comments.items), 'comments list is readable');
    const comment = request(session, 'POST', `/api/v1/feeds/${feedId}/comments`, { content: `부하 테스트 ${fixture.runId}` }, 'POST comments', 201);
    requireValue(!!comment.id && comment.isMine === true, 'comment is created by this member');
    const like = request(session, 'PUT', `/api/v1/feeds/${feedId}/like`, null, 'PUT like');
    requireValue(like.likedByMe === true, 'like was applied');
  });

  if (roleIndex < 100) journey('records', () => {
    for (const month of [fixture.currentMonth, fixture.previousMonth]) {
      const [year, monthNumber] = month.split('-').map(Number);
      const timeline = request(session, 'GET', `/api/v1/diaries?year=${year}&month=${monthNumber}`, null, 'GET diaries month');
      requireValue(timeline.days.some((day) => day.items.length > 0), 'monthly diary data exists');
    }
    const diary = request(session, 'GET', `/api/v1/diaries/${member.diaryId}`, null, 'GET diaries/:id');
    requireValue(diary.id === member.diaryId && diary.generation.status === 'SUCCEEDED', 'own previous diary is readable');
  });
}

export function feedRead(data) {
  const scenario = execution.scenario.name;
  const stage = scenario === 'feed_read_10' ? '10' : scenario === 'feed_read_20' ? '20' : '';
  requireValue(!!stage, 'feed read uses a configured stage');
  const iteration = execution.scenario.iterationInTest;
  const limit = stage === '10' ? 3000 : 12000;
  if (iteration === limit) return;
  requireValue(iteration < limit, 'unexpected extra feed read');
  const session = data.sessions[iteration % memberCount];
  const response = http.get(`${baseUrl}/api/v1/feeds?sort=LATEST&size=20&categoryId=${data.categoryId}`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    timeout: '15s', redirects: 0, tags: { kind: 'feed_read', name: 'GET feeds latest extra', stage },
  });
  feedReadRequests.add(1, { stage });
  let valid = response.status === 200;
  if (valid) {
    try {
      const body = response.json();
      valid = Array.isArray(body.items) && body.items.length === 20;
    } catch (_) { valid = false; }
  }
  feedReadFailures.add(!valid, { stage });
  feedReadDuration.add(response.timings.duration, { stage });
  warnSlowResponse(response, `GET feeds latest extra stage=${stage}`);
  check(valid, { 'extra feed read returns 20 items': (value) => value });
}

function pushPhase(data) {
  const elapsed = (Date.now() - data.startedAt) / 1000;
  return pushBurstSeconds.some((start) => elapsed >= start && elapsed < start + 60) ? 'push' : 'quiet';
}

function pushRequest(data, session, method, path, payload, name, expectedStatus) {
  const response = http.request(method, `${baseUrl}${path}`, payload === null ? null : JSON.stringify(payload), {
    headers: {
      Authorization: `Bearer ${session.accessToken}`, 'X-XSRF-TOKEN': session.csrfToken,
      'Content-Type': 'application/json',
    },
    cookies: { 'XSRF-TOKEN': { value: session.csrfToken, replace: true } },
    timeout: '15s', redirects: 0, tags: { kind: 'push_api', name },
  });
  const phase = pushPhase(data);
  const success = response.status === expectedStatus;
  pushApiRequests.add(1, { name, phase });
  pushApiFailures.add(!success, { name, phase });
  pushApiDuration.add(response.timings.duration, { name, phase });
  const traceId = warnSlowResponse(response, name);
  if (!success) console.error(`${name}: received HTTP ${response.status}, traceId=${traceId}`);
  requireValue(success, `${name}: HTTP ${expectedStatus}`);
  return json(response, name);
}

// 피드를 읽는 일반 요청이다. 발송 직후 60초와 그 밖의 응답 시간을 phase 태그로 나눠 비교한다.
export function pushBackground(data) {
  const iteration = execution.scenario.iterationInTest;
  const session = data.sessions[iteration % pushSessionCount];
  const page = pushRequest(data, session, 'GET', `/api/v1/feeds?sort=LATEST&size=20&categoryId=${data.categoryId}`,
    null, 'GET feeds latest', 200);
  requireValue(Array.isArray(page.items) && page.items.length > 0, 'latest page is populated');
  const chosen = page.items[iteration % page.items.length];
  pushRequest(data, session, 'GET', `/api/v1/feeds/${chosen.id}`, null, 'GET feeds/:id', 200);
}

// 피드 하나를 게시하면 작성자를 뺀 등록 기기마다 발송 작업이 하나씩 생긴다.
// 이어서 단 댓글은 피드 작성자와 앞선 댓글 작성자에게, 좋아요는 묶음 시간이 지난 뒤 피드 작성자에게 간다.
// 댓글과 좋아요 작업은 새 피드 작업 뒤에 줄을 서므로 반응 알림이 얼마나 밀리는지도 함께 본다.
export function pushPublish(data) {
  const burst = Number(execution.scenario.name.replace('push_burst_', '')) - 1;
  const index = pushBurstAuthors[burst];
  requireValue(index !== undefined, 'push burst uses a configured author');
  const member = fixture.members[index];
  const feed = pushRequest(data, data.sessions[index], 'POST', '/api/v1/feeds',
    { diaryId: member.diaryId, categoryId: data.categoryId }, 'POST feeds', 201);
  requireValue(!!feed.id, 'burst feed was published');
  pushPublished.add(1);
  for (let step = 0; step < pushCommentsPerBurst; step += 1) {
    sleep(pushReactionInterval);
    pushRequest(data, data.sessions[pushFirstCommenter + step], 'POST', `/api/v1/feeds/${feed.id}/comments`,
      { content: `부하 시험 댓글 ${step + 1}` }, 'POST feeds/:id/comments', 201);
    pushCommented.add(1);
    for (let like = 0; like < pushLikesPerComment; like += 1) {
      const liker = pushFirstLiker + step * pushLikesPerComment + like;
      pushRequest(data, data.sessions[liker], 'PUT', `/api/v1/feeds/${feed.id}/like`, null,
        'PUT feeds/:id/like', 200);
      pushLiked.add(1);
    }
  }
}
