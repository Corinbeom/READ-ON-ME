const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const axios = require('axios');

function loadApi(stored = {}) {
  const alerts = [];
  const source = readFileSync(path.join(__dirname, '../src/services/api.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const context = {
    exports: {}, __DEV__: true, process: { env: {} }, URL,
    require(name) {
      if (name === 'axios') return axios;
      if (name === '@react-native-async-storage/async-storage') return { default: { getItem: async key => stored[key] ?? null } };
      if (name === 'react-native') return { Platform: { OS: 'web' } };
      if (name === 'expo-constants') return { default: { expoConfig: { hostUri: 'localhost:8081' } } };
      if (name.endsWith('readingStatus')) return { ReadingStatus: {} };
      if (name.endsWith('/alert')) return { default: (...args) => alerts.push(args) };
      if (name.endsWith('apiErrorHandler')) return { handleApiError: () => 'API failure' };
      if (name.endsWith('sessionRefresh')) return { createSessionRefresher: () => async () => ({ status: 'invalid' }) };
      if (name.endsWith('signupRef')) return { SIGNUP_REF_KEY: 'signup-ref:v1', validRef: value => (value && /^[a-z0-9_-]{1,32}$/.test(value) ? value : null) };
      throw new Error(`Unexpected import ${name}`);
    },
  };
  vm.runInNewContext(outputText, context);
  return { ...context.exports, alerts };
}

function failRequests(api) {
  api.defaults.adapter = async (config) => {
    throw new axios.AxiosError('Service unavailable', 'ERR_BAD_RESPONSE', config, undefined,
      { status: 503, statusText: 'Unavailable', data: {}, headers: {}, config });
  };
}

test('a cancelled request rejects without showing a global error alert', async () => {
  const { api, bookApi, alerts } = loadApi();
  api.defaults.adapter = async (config) => { throw new axios.CanceledError('Superseded search', config); };
  await assert.rejects(bookApi.searchBooks({ query: '1984' }), axios.isCancel);
  assert.equal(alerts.length, 0);
});

test('a search handled on its screen rejects for inline recovery without a duplicate alert', async () => {
  const { api, bookApi, alerts } = loadApi();
  failRequests(api);
  await assert.rejects(bookApi.searchBooks({ query: '1984' }, { handleErrorLocally: true }),
    (error) => error.response.status === 503);
  assert.equal(alerts.length, 0);
});

test('search consumers without local error handling retain the existing global alert', async () => {
  const { api, bookApi, alerts } = loadApi();
  failRequests(api);
  await assert.rejects(bookApi.searchBooks({ query: '1984' }));
  assert.equal(alerts.length, 1);
});


test('library sections handle their own errors without changing default callers', async () => {
  const { api, bookApi, reviewApi, userApi, alerts } = loadApi();
  failRequests(api);
  const options = { signal: new AbortController().signal, handleErrorLocally: true };
  for (const request of [bookApi.getUserLibrary, reviewApi.getMyReviews, userApi.getReadingKeywords]) {
    await assert.rejects(request(options));
  }
  assert.equal(alerts.length, 0);
  await assert.rejects(bookApi.getUserLibrary());
  assert.equal(alerts.length, 1);
});

test('library status writes can recover inline without duplicate global alerts', async () => {
  const { api, bookApi, alerts } = loadApi();
  failRequests(api);
  await assert.rejects(bookApi.updateBookStatus(12, 'READING', { handleErrorLocally: true }));
  assert.equal(alerts.length, 0);
  await assert.rejects(bookApi.updateBookStatus(12, 'READING'));
  assert.equal(alerts.length, 1);
});

test('home list requests handle errors inline without changing their default consumers', async () => {
  const { api, bookApi, recommendationApi, alerts } = loadApi();
  failRequests(api);
  const options = { signal: new AbortController().signal, handleErrorLocally: true };
  await assert.rejects(bookApi.getPopularBooksFromLibrary(30, options));
  await assert.rejects(recommendationApi.getRecommendations(options));
  await assert.rejects(bookApi.getBooksByIds([1], options));
  assert.equal(alerts.length, 0);
  await assert.rejects(bookApi.getPopularBooksFromLibrary());
  await assert.rejects(recommendationApi.getRecommendations());
  await assert.rejects(bookApi.getBooksByIds([1]));
  assert.equal(alerts.length, 3);
});

test('notification, review, and first ISBN save failures can be retried inline', async () => {
  const { api, notificationApi, reviewApi, bookApi, alerts } = loadApi();
  failRequests(api);
  const options = { handleErrorLocally: true };
  await assert.rejects(notificationApi.getNotifications(options));
  await assert.rejects(reviewApi.getReviewsByBook(12, 'latest', options));
  await assert.rejects(bookApi.updateBookStatusByIsbn('9788925588735', 'READING', options));
  assert.equal(alerts.length, 0);
});

test('only an explicit expired-session response notifies the session owner with the rejected bearer', async () => {
  const { api, observeSessionExpiry, alerts } = loadApi();
  const rejected = [];
  const stop = observeSessionExpiry(token => rejected.push(token));
  for (const [status, code, bearer] of [
    [401, 'SESSION_EXPIRED', 'previous-session'], [401, 'INVALID_LOGIN', null],
    [403, 'FORBIDDEN', 'valid-session'], [503, 'UNAVAILABLE', 'valid-session'],
  ]) {
    api.defaults.adapter = async config => {
      throw new axios.AxiosError('fixture', undefined, config, undefined,
        { status, data: { code }, headers: {}, config });
    };
    await assert.rejects(api.get('/api/users/profile', {
      headers: bearer ? { Authorization: 'Bearer ' + bearer } : {},
    }));
  }
  stop();
  assert.deepEqual(rejected, ['previous-session']);
  assert.deepEqual(alerts, []);
});

test('job submission waits for the original acknowledgement without extending polling', async () => {
  const { api, aiJobApi } = loadApi();
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push([config.method, config.timeout, config.headers.get('Idempotency-Key')]);
    return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
  };

  await aiJobApi.submit('책 추천', 'stable-key');
  await aiJobApi.get('existing-job');

  assert.deepEqual(calls, [['post', 30_000, 'stable-key'], ['get', 10_000, undefined]]);
});

test('job submission names the source and defaults to the reviewed list', async () => {
  const { api, aiJobApi } = loadApi();
  const bodies = [];
  api.defaults.adapter = async (config) => {
    bodies.push(JSON.parse(config.data));
    return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
  };

  await aiJobApi.submit('책 추천', 'corpus-key');
  await aiJobApi.submit('책 추천', 'list-key', 'MY_LIST');

  assert.deepEqual(bodies, [{ query: '책 추천', source: 'CORPUS' }, { query: '책 추천', source: 'MY_LIST' }]);
});

test('guest-trial requests carry the link tag that brought the visitor, and nothing when there is none', async () => {
  const bodies = [];
  const capture = async (config) => {
    bodies.push(JSON.parse(config.data));
    return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
  };
  const tagged = loadApi({ 'signup-ref:v1': 'naverblog' });
  tagged.api.defaults.adapter = capture;
  await tagged.guestTrialApi.borrowable({ libCode: '111020', libName: '정독도서관', text: '소년이 온다' });
  await tagged.guestTrialApi.pick('퇴근길', []);
  const untagged = loadApi({ 'signup-ref:v1': 'Bad Ref!' });
  untagged.api.defaults.adapter = capture;
  await untagged.guestTrialApi.borrowable({ libCode: '111020', libName: '정독도서관', text: '소년이 온다' });

  assert.equal(bodies[0].ref, 'naverblog');
  assert.equal(bodies[1].ref, 'naverblog');
  assert.equal('ref' in bodies[2], false);
});
