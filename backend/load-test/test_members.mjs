import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./members.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace(/^export /gm, '');

function runner(mode = 'peak', env = {}) {
  const metrics = {};
  class Metric {
    constructor(name) {
      this.values = metrics[name] = [];
      // Tags stay out of deepEqual comparisons of the recorded values.
      Object.defineProperty(this.values, 'tags', { value: [] });
    }
    add(value, tags = {}) { this.values.push(value); this.values.tags.push(tags); }
  }
  const fixture = {
    version: 3, runName: 'test', baseUrl: 'http://127.0.0.1', runId: 'run-1', cleanupKey: 'ab'.repeat(32),
    categoryName: 'load-category', date: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10),
    members: Array.from({ length: mode === 'mixed' || mode === 'push' ? 1200 : 200 }, (_, i) => ({
      id: String(i), refreshToken: `refresh-${i}`, diaryId: `diary-${i}`,
    })),
  };
  const selected = [];
  const warnings = [];
  const sessions = new Proxy({}, {
    get: (_, index) => {
      selected.push(Number(index));
      return { csrfToken: 'test-csrf' };
    },
  });
  const context = vm.createContext({
    __ENV: { MODE: mode, ...env }, open: () => JSON.stringify(fixture),
    crypto: { hmac: (algorithm, key, message, encoding) => createHmac(algorithm, key).update(message).digest(encoding) },
    execution: { scenario: { iterationInTest: 0 } },
    Counter: Metric, Rate: Metric, Trend: Metric,
    check: (value, checks) => Object.values(checks).every((fn) => fn(value)),
    sleep() {},
    fail: (message) => { throw new Error(message); },
    http: {
      request: () => { throw new Error('HTTP must not be used by routing tests'); },
      expectedStatuses: (...statuses) => statuses,
      cookieJar: () => ({
        clear() {}, set() {}, cookiesForURL: () => ({ 'XSRF-TOKEN': ['test-csrf'] }),
      }),
    },
    data: { sessions }, journeys: [],
    console: { warn: (message) => warnings.push(message), error() {} },
  });
  vm.runInContext(source, context);
  // Verify visit routing independently of the HTTP actions inside each journey.
  vm.runInContext('const executeJourney = journey; journey = (name) => journeys.push(name)', context);
  return {
    metrics, selected, warnings, context,
    visit(iteration) {
      context.execution.scenario.iterationInTest = iteration;
      vm.runInContext('memberVisit(data)', context);
    },
  };
}

test('200 peak visits retain all members, action counts and strict thresholds', () => {
  const r = runner();
  for (let i = 0; i < 200; i++) r.visit(i);
  assert.equal(new Set(r.selected).size, 200);
  assert.equal(r.metrics.member_visits.length, 200);
  const counts = {};
  for (const name of r.context.journeys) counts[name] = (counts[name] || 0) + 1;
  assert.deepEqual(counts, { create_publish: 20, records: 100, browse: 160, react: 60 });
  assert.equal(vm.runInContext('options.thresholds.business_requests[0]', r.context), 'count==1580');
  assert.equal(vm.runInContext('options.thresholds["business_requests{api:GET users/:id/profile}"][0]', r.context), 'count==160');
  assert.equal(vm.runInContext('options.thresholds.member_visits[0]', r.context), 'count==200');
  assert.equal(vm.runInContext('options.thresholds.dropped_iterations[0]', r.context), 'count==0');
});

test('mixed visits use all 1200 members with the original action proportions', () => {
  const r = runner('mixed');
  for (let i = 0; i < 1200; i++) r.visit(i);
  assert.equal(new Set(r.selected).size, 1200);
  const counts = {};
  for (const name of r.context.journeys) counts[name] = (counts[name] || 0) + 1;
  assert.deepEqual(counts, { create_publish: 120, records: 600, browse: 960, react: 360 });
  assert.equal(vm.runInContext('options.scenarios.members.rate', r.context), 80);
  assert.equal(vm.runInContext('options.scenarios.feed_read_10.rate', r.context), 10);
  assert.equal(vm.runInContext('options.scenarios.feed_read_20.rate', r.context), 20);
  assert.equal(vm.runInContext('options.scenarios.feed_read_20.startTime', r.context), '5m');
  assert.equal(vm.runInContext('options.thresholds["feed_read_requests{stage:20}"][0]', r.context), 'count==12000');
  assert.equal(vm.runInContext('options.thresholds["business_requests{api:GET users/:id/profile}"][0]', r.context), 'count==960');
  r.context.data = undefined;
  r.visit(1200);
  assert.throws(() => r.visit(1201), /Unexpected extra visit/);
});

test('mixed extra feed reads record failures separately by stage', () => {
  const r = runner('mixed');
  r.context.data.categoryId = 10;
  let response = { status: 200, timings: { duration: 42 }, json: () => ({ items: Array(20).fill({}) }) };
  r.context.http.get = (_url, options) => {
    assert.equal(options.tags.stage, r.context.execution.scenario.name === 'feed_read_10' ? '10' : '20');
    return response;
  };
  r.context.execution.scenario = { name: 'feed_read_10', iterationInTest: 0 };
  vm.runInContext('feedRead(data)', r.context);
  r.context.execution.scenario = { name: 'feed_read_20', iterationInTest: 0 };
  response = { status: 503, timings: { duration: 60 } };
  vm.runInContext('feedRead(data)', r.context);
  assert.deepEqual(r.metrics.feed_read_failures, [false, true]);
  assert.deepEqual(r.metrics.feed_read_duration, [42, 60]);
  assert.equal(r.metrics.business_failures.length, 0);
  r.context.execution.scenario.iterationInTest = 12000;
  vm.runInContext('feedRead(data)', r.context);
  assert.equal(r.metrics.feed_read_requests.length, 2);
});

test('mixed generation distinguishes capacity rejection from unexpected 503', () => {
  for (const [code, rejected] of [['GENERATION_CAPACITY_EXCEEDED', true], ['OTHER_ERROR', false]]) {
    const r = runner('mixed');
    r.context.http.request = (method) => method === 'GET'
      ? { status: 200, timings: { duration: 5 }, json: () => ({ remainingCount: 1 }) }
      : { status: 503, timings: { duration: 5 }, json: () => ({ code }) };
    vm.runInContext("journey = (name, action) => { if (name === 'create_publish') { try { action(); } catch (_) {} } }", r.context);
    r.visit(0);
    assert.equal(r.metrics.generation_attempts.length, 1);
    assert.equal(r.metrics.generation_capacity_rejected.length, rejected ? 1 : 0);
    assert.equal(r.metrics.generation_failed.length, rejected ? 0 : 1);
    assert.deepEqual(r.metrics.business_failures, [false, !rejected]);
  }
});

test('mixed generation records acceptance and completion before publishing', () => {
  const r = runner('mixed');
  const diary = { id: 'diary', generation: { id: 'job', status: 'PENDING' } };
  const responses = {
    'GET generation-usage': [200, { remainingCount: 1 }],
    'POST load-test diaries': [202, diary],
    'GET generation status': [200, { id: 'job', status: 'SUCCEEDED', diaryId: 'diary' }],
    'POST feeds': [201, { id: 'feed' }],
    'GET feeds/:id': [200, { id: 'feed', isMine: true }],
  };
  r.context.http.request = (_method, _url, _body, options) => {
    const [status, body] = responses[options.tags.name];
    return { status, timings: { duration: 10 }, json: () => body };
  };
  vm.runInContext("journey = (name, action) => { if (name === 'create_publish') action(); }", r.context);
  r.visit(0);
  assert.equal(r.metrics.generation_attempts.length, 1);
  assert.equal(r.metrics.generation_accepted.length, 1);
  assert.equal(r.metrics.generation_completed.length, 1);
  assert.equal(r.metrics.generation_failed.length, 0);
  assert.equal(r.metrics.generation_capacity_rejected.length, 0);
});

test('the final peak boundary slot does not access accounts or count a visit', () => {
  const r = runner();
  // An absent session payload must be safe because the guard runs first.
  r.context.data = undefined;
  r.visit(200);
  assert.deepEqual(r.selected, []);
  assert.equal(r.metrics.member_visits.length, 0);
  assert.equal(r.metrics.business_requests.length, 0);
  assert.equal(r.context.journeys.length, 0);
});

test('unexpected peak slots after the boundary still fail', () => {
  const r = runner();
  assert.throws(() => r.visit(201), /Unexpected extra visit/);
  assert.deepEqual(r.selected, []);
});

test('smoke keeps four selected members and rejects an extra visit', () => {
  const r = runner('smoke');
  for (let i = 0; i < 4; i++) r.visit(i);
  assert.deepEqual(r.selected, [0, 40, 160, 190]);
  assert.equal(r.metrics.member_visits.length, 4);
  assert.equal(vm.runInContext('options.thresholds.business_requests[0]', r.context), 'count==30');
  assert.equal(vm.runInContext('options.thresholds["business_requests{api:GET users/:id/profile}"][0]', r.context), 'count==2');
  assert.throws(() => r.visit(4), /Unexpected extra visit/);
});

test('browsing measures the selected feed author profile and checks both follow counts', () => {
  const authorId = '00000000-0000-0000-0000-000000000001';
  const profile = { id: authorId, followerCount: 3, followingCount: 0 };
  for (const [body, success] of [
    [profile, true],
    [{ ...profile, id: 'another-member' }, false],
    [{ ...profile, followerCount: -1 }, false],
    [{ ...profile, followingCount: undefined }, false],
  ]) {
    const r = runner('smoke');
    const session = { accessToken: 'test-access', csrfToken: 'test-csrf' };
    r.context.data = { categoryId: 10, sessions: { 40: session } };
    const responses = {
      'GET categories': [{ id: 10 }],
      'GET feeds latest': {
        items: Array.from({ length: 20 }, (_, id) => ({ id })), hasNext: true, nextCursor: 'cursor',
      },
      'GET feeds next': { items: [{ id: 20 }] },
      'GET feeds popular': { items: [{ id: 7 }] },
      'GET feeds/:id': { id: 7, author: { id: authorId } },
      'GET users/:id/profile': body,
    };
    const profileCalls = [];
    r.context.http.request = (method, url, payload, options) => {
      const name = options.tags.name;
      if (name === 'GET users/:id/profile') {
        profileCalls.push({ method, url, payload, auth: options.headers.Authorization, kind: options.tags.kind });
      }
      return { status: 200, timings: { duration: 10 }, json: () => responses[name] };
    };
    vm.runInContext("journey = (name, action) => { if (name === 'browse') executeJourney(name, action); }", r.context);
    r.visit(1);
    assert.deepEqual(profileCalls, [{
      method: 'GET', url: `http://127.0.0.1/api/v1/users/${authorId}/profile`, payload: null,
      auth: 'Bearer test-access', kind: 'business',
    }]);
    assert.equal(r.metrics.business_requests.length, 6);
    assert.equal(r.metrics.business_requests.tags.at(-1).api, 'GET users/:id/profile');
    assert.deepEqual(r.metrics.journey_success, [success]);
  }
});

test('slow ordinary requests log API timing without secrets or response bodies', () => {
  const r = runner();
  r.context.http.request = () => ({
    status: 200, timings: { duration: 10774, waiting: 10764 },
    headers: { 'X-Trace-Id': '217c9d38b6924cf98ebadba8f78d6438' },
    json: () => ({ privateValue: 'private-response' }),
  });
  vm.runInContext("request({ accessToken: 'private-token', csrfToken: 'private-csrf' }, 'GET', '/api/v1/feeds?cursor=private-cursor', null, 'GET feeds latest')", r.context);
  assert.deepEqual(r.warnings, ['GET feeds latest: slow response HTTP 200, durationMs=10774, blockedMs=unavailable, connectingMs=unavailable, tls_handshakingMs=unavailable, sendingMs=unavailable, waitingMs=10764, receivingMs=unavailable, traceId=217c9d38b6924cf98ebadba8f78d6438']);
  assert.ok(!r.warnings.join('').includes('private-'));
  assert.equal(r.metrics.business_requests.length, 1);
});

test('slow requests retain finite transport timings and reject invalid timings', () => {
  const r = runner();
  r.context.http.request = () => ({
    status: 200,
    timings: { duration: 2000, blocked: 2, connecting: 3, tls_handshaking: 4,
      sending: -1, waiting: NaN, receiving: Infinity },
    json: () => ({}),
  });
  vm.runInContext("request({}, 'GET', '/api/v1/feeds', null, 'GET feeds latest')", r.context);
  assert.match(r.warnings[0], /blockedMs=2, connectingMs=3, tls_handshakingMs=4/);
  assert.match(r.warnings[0], /sendingMs=unavailable, waitingMs=unavailable, receivingMs=unavailable/);
});

test('missing or malformed response trace IDs are not copied into logs', () => {
  for (const headers of [undefined, { 'X-Trace-Id': 'private-value\nforged-log' }]) {
    const r = runner();
    r.context.http.request = () => ({
      status: 200, timings: { duration: 1000, waiting: 990 }, headers, json: () => ({}),
    });
    vm.runInContext("request({}, 'GET', '/api/v1/feeds', null, 'GET feeds latest')", r.context);
    assert.ok(r.warnings[0].endsWith('traceId=unavailable'));
    assert.ok(!r.warnings[0].includes('private-value'));
  }
});

test('generation acceptance is measured as a fast API request and warns on delays', () => {
  const r = runner();
  r.context.http.request = () => ({ status: 200, timings: { duration: 999 }, json: () => ({}) });
  vm.runInContext("request({}, 'GET', '/api/v1/feeds', null, 'GET feeds latest')", r.context);
  r.context.http.request = () => ({ status: 202, timings: { duration: 30000 }, json: () => ({}) });
  vm.runInContext("request({}, 'POST', '/api/v1/load-test/diaries', null, 'POST load-test diaries', 202)", r.context);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.metrics.generation_duration.length, 0);
  assert.equal(r.metrics.ordinary_api_duration.length, 2);
});

test('creation accepts HTTP 202 and waits for completion before publishing with HTTP 201', () => {
  const r = runner();
  const calls = [];
  const diary = { id: 'diary', generation: { id: 'job', status: 'PENDING' } };
  const responses = {
    'GET generation-usage': [200, { remainingCount: 2 }],
    'POST load-test diaries': [202, diary],
    'GET generation status': [200, { id: 'job', status: 'SUCCEEDED', diaryId: 'diary', errorCode: null }],
    'POST feeds': [201, { id: 'feed' }],
    'GET feeds/:id': [200, { id: 'feed', isMine: true }],
  };
  r.context.http.request = (_method, _url, _body, options) => {
    const name = options.tags.name;
    if (name === 'GET generation status') assert.equal(_url, 'http://127.0.0.1/api/v1/diary-generations/job');
    calls.push(name);
    const [status, body] = responses[name];
    return { status, timings: { duration: 10 }, json: () => body };
  };
  vm.runInContext("journey = (name, action) => { if (name === 'create_publish') action(); }", r.context);

  r.visit(0);

  assert.deepEqual(calls, [
    'GET generation-usage', 'POST load-test diaries', 'GET generation status', 'POST feeds', 'GET feeds/:id',
  ]);
  assert.deepEqual(r.metrics.business_failures, [false, false, false, false]);
  assert.equal(r.metrics.generation_status_requests.length, 1);
  assert.equal(r.metrics.generation_duration.length, 1);
});

function generationRunner(states) {
  const r = runner();
  r.context.clock = 0;
  r.context.Date = class extends Date { static now() { return r.context.clock; } };
  r.context.sleep = seconds => { r.context.clock += seconds * 1000; };
  let index = 0;
  r.context.http.request = () => ({
    status: 200,
    json: () => ({ id: 'job', status: states[Math.min(index++, states.length - 1)], diaryId: 'diary', errorCode: null }),
  });
  return r;
}

test('generation polling preserves business request counts and measures queue waiting through completion', () => {
  const r = generationRunner(['PENDING', 'PROCESSING', 'SUCCEEDED']);
  vm.runInContext("waitForGeneration({}, { id: 'diary', generation: { id: 'job' } }, 0)", r.context);
  assert.deepEqual(r.metrics.generation_duration, [2000]);
  assert.equal(r.metrics.generation_status_requests.length, 3);
  assert.equal(r.metrics.business_requests.length, 0);
  assert.equal(r.metrics.ordinary_api_duration.length, 0);
});

test('pending jobs have a bounded wait and are not reported as completed', () => {
  const r = generationRunner(['PENDING']);
  assert.throws(() => vm.runInContext("waitForGeneration({}, { id: 'diary', generation: { id: 'job' } }, 0)", r.context), /75 seconds/);
  assert.equal(r.context.clock, 75000);
  assert.equal(r.metrics.generation_duration.length, 0);
});

test('failed generation stops polling and does not count as completion', () => {
  const r = generationRunner(['FAILED']);
  assert.throws(() => vm.runInContext("waitForGeneration({}, { id: 'diary', generation: { id: 'job' } }, 0)", r.context), /has not failed/);
  assert.equal(r.metrics.generation_status_requests.length, 1);
  assert.equal(r.metrics.generation_duration.length, 0);
});

test('polling rejects HTTP errors and mismatched job IDs', () => {
  for (const response of [
    { status: 404 },
    { status: 200, json: () => ({ id: 'other-job', status: 'SUCCEEDED', diaryId: 'diary' }) },
    { status: 200, json: () => ({ id: 'job', status: 'SUCCEEDED', diaryId: 'other-diary' }) },
  ]) {
    const r = generationRunner([]);
    r.context.http.request = () => response;
    assert.throws(() => vm.runInContext("waitForGeneration({}, { id: 'diary', generation: { id: 'job' } }, 0)", r.context));
    assert.equal(r.metrics.generation_duration.length, 0);
  }
});

function pushHttp(r, devices) {
  const requests = [];
  const refreshTokens = [];
  r.context.http.cookieJar = () => ({
    clear() {}, set: (_url, name, value) => { if (name === 'refresh_token') refreshTokens.push(value); },
  });
  r.context.http.request = (method, url, payload, params) => {
    requests.push({ method, url, payload, auth: params?.headers?.Authorization });
    const body = url.endsWith('/auth/csrf') ? { token: 'csrf' }
      : url.endsWith('/auth/refresh') ? { tokenType: 'Bearer', accessToken: `access-${requests.length}`, expiresIn: 1800 }
        : url.includes('/push-registrations/') ? { id: 'registration', version: 0, stateVersion: 1 }
          : url.endsWith('/load-test/ai-stub') ? { environment: 'dev', pushEnabled: true,
            pushSender: r.pushSender ?? 'fake', likeDigestWindowSeconds: r.likeDigestWindowSeconds ?? 60 }
          : url.endsWith('/me') ? { id: '0', role: 'USER' }
            : url.endsWith('/categories') ? [{ id: 3, name: 'load-category' }]
              : { id: 'feed-1' };
    const created = method === 'POST' && (url.endsWith('/feeds') || url.endsWith('/comments'));
    return { status: created ? 201 : 200, timings: { duration: 5 }, headers: {},
      json: () => body };
  };
  return { requests, refreshTokens };
}

test('push mode validates the device count and schedules three bursts', () => {
  for (const devices of ['199', '2401', 'abc', '']) {
    assert.throws(() => runner('push', { PUSH_DEVICES: devices }), /PUSH_DEVICES/);
  }
  const r = runner('push', { PUSH_DEVICES: '600' });
  const scenarios = vm.runInContext('options.scenarios', r.context);
  assert.deepEqual(['push_burst_1', 'push_burst_2', 'push_burst_3'].map((name) => scenarios[name].startTime),
    ['60s', '180s', '300s']);
  assert.equal(scenarios.push_background.rate, 5);
  assert.equal(vm.runInContext('options.thresholds.push_registered[0]', r.context), 'count==600');
  assert.equal(vm.runInContext('options.thresholds.push_published[0]', r.context), 'count==3');
  assert.equal(vm.runInContext('options.thresholds.push_commented[0]', r.context), 'count==30');
  assert.equal(vm.runInContext('options.thresholds.push_liked[0]', r.context), 'count==150');
  const thresholds = Object.keys(vm.runInContext('options.thresholds', r.context));
  assert.ok(!thresholds.includes('push_api_duration{phase:push}'));
  for (const name of ['GET feeds latest', 'GET feeds/:id']) {
    for (const phase of ['quiet', 'push']) assert.ok(thresholds.includes(`push_api_duration{name:${name},phase:${phase}}`));
  }
});

test('push setup registers every device in its own session and keeps the first 200 members', () => {
  const r = runner('push', { PUSH_DEVICES: '1208' });
  const { requests, refreshTokens } = pushHttp(r, 1208);
  const data = vm.runInContext('setup()', r.context);
  const registrations = requests.filter((request) => request.url.includes('/push-registrations/'));
  assert.equal(registrations.length, 1208);
  assert.equal(new Set(registrations.map((request) => request.url)).size, 1208);
  assert.ok(registrations.every((request) => /\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/
    .test(request.url)));
  assert.equal(new Set(registrations.map((request) => JSON.parse(request.payload).fid)).size, 1208);
  assert.equal(refreshTokens.length, 1208);
  // Device 1207 is member 7's second device. Python push.device_token computes the same value.
  assert.equal(refreshTokens[0], '9e3ef2cf026d5eab6e31acea7c399c11fb505aec3ef6c7095629a468f195a0a5');
  assert.equal(refreshTokens.at(-1), 'refresh-0');
  assert.equal(Object.keys(data.sessions).length, 200);
  assert.equal(data.categoryId, 3);
  assert.equal(r.metrics.push_registered.length, 1208);
});

test('push setup stops before registering any device unless the backend uses the fake sender', () => {
  for (const pushSender of ['fcm', undefined]) {
    const r = runner('push', { PUSH_DEVICES: '600' });
    r.pushSender = pushSender ?? 'unknown';
    const { requests } = pushHttp(r, 600);
    assert.throws(() => vm.runInContext('setup()', r.context), /fake push sender/);
    assert.equal(requests.filter((request) => request.url.includes('/push-registrations/')).length, 0);
  }
});

test('push setup stops when like digests would close after the run', () => {
  for (const seconds of [600, 0, undefined]) {
    const r = runner('push', { PUSH_DEVICES: '600' });
    r.likeDigestWindowSeconds = seconds ?? 'unknown';
    const { requests } = pushHttp(r, 600);
    assert.throws(() => vm.runInContext('setup()', r.context), /like digests within 60s/);
    assert.equal(requests.filter((request) => request.url.includes('/push-registrations/')).length, 0);
  }
});

test('push bursts publish, comment and like in order with separate members', () => {
  const r = runner('push', { PUSH_DEVICES: '600' });
  const { requests } = pushHttp(r, 600);
  r.context.data = {
    sessions: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i, { accessToken: `access-${i}`, csrfToken: 'c' }])),
    categoryId: 3, startedAt: Date.now() - 61000,
  };
  r.context.execution.scenario = { name: 'push_burst_2', iterationInTest: 0 };
  vm.runInContext('pushPublish(data)', r.context);
  assert.deepEqual(JSON.parse(requests[0].payload), { diaryId: 'diary-1', categoryId: 3 });
  assert.equal(requests[0].auth, 'Bearer access-1');
  const comments = requests.filter((request) => request.url.endsWith('/api/v1/feeds/feed-1/comments'));
  const likes = requests.filter((request) => request.url.endsWith('/api/v1/feeds/feed-1/like'));
  assert.deepEqual(comments.map((request) => request.auth),
    Array.from({ length: 10 }, (_, i) => `Bearer access-${3 + i}`));
  assert.deepEqual(likes.map((request) => request.auth),
    Array.from({ length: 50 }, (_, i) => `Bearer access-${13 + i}`));
  assert.ok(likes.every((request) => request.method === 'PUT' && request.payload === null));
  // Each comment is followed by its five likes, so later comments notify earlier commenters during the burst.
  assert.deepEqual(requests.slice(1, 7).map((request) => request.method), ['POST', 'PUT', 'PUT', 'PUT', 'PUT', 'PUT']);
  assert.equal(r.metrics.push_published.length, 1);
  assert.equal(r.metrics.push_commented.length, 10);
  assert.equal(r.metrics.push_liked.length, 50);
  assert.ok(r.metrics.push_api_failures.every((failed) => failed === false));
  assert.ok(r.metrics.push_api_duration.tags.every((tags) => tags.phase === 'push'));
});

test('push reads are tagged as push only during the 60 seconds after each burst', () => {
  const r = runner('push', { PUSH_DEVICES: '600' });
  const requests = [];
  r.context.http.request = (method, url) => {
    requests.push({ method, url });
    return { status: 200, timings: { duration: 7 }, headers: {}, json: () => ({ items: [{ id: 'feed-9' }] }) };
  };
  r.context.Date = class extends Date { static now() { return r.context.clock; } };
  r.context.data = { sessions: { 4: { accessToken: 'a', csrfToken: 'c' } }, categoryId: 3, startedAt: 0 };
  r.context.execution.scenario = { name: 'push_background', iterationInTest: 4 };
  const phases = [59, 60, 119.999, 120, 180, 300, 359.999, 360].map((seconds) => {
    r.context.clock = seconds * 1000;
    vm.runInContext('pushBackground(data)', r.context);
    return r.metrics.push_api_duration.tags.at(-1).phase;
  });
  assert.deepEqual(phases, ['quiet', 'push', 'push', 'quiet', 'push', 'push', 'push', 'quiet']);
  assert.ok(requests.at(-1).url.endsWith('/api/v1/feeds/feed-9'));
  assert.deepEqual(JSON.parse(JSON.stringify(r.metrics.push_api_requests.tags.slice(0, 2))), [
    { name: 'GET feeds latest', phase: 'quiet' }, { name: 'GET feeds/:id', phase: 'quiet' },
  ]);
});
