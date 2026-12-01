const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/sessionRefresh.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
});
const context = { exports: {}, Promise };
vm.runInNewContext(outputText, context);
const { createSessionRefresher } = context.exports;

function memoryStorage(initial) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: async (key) => values.get(key) ?? null,
    multiGet: async (keys) => keys.map((key) => [key, values.get(key) ?? null]),
    multiSet: async (pairs) => { for (const [key, value] of pairs) values.set(key, value); },
  };
}

function setup({ exchange, initial = { accessToken: 'old-access', refreshToken: 'old-refresh' } }) {
  const storage = memoryStorage(initial);
  const refreshed = [];
  const refresh = createSessionRefresher({
    storage,
    exchange,
    statusOf: (error) => error.status,
    onRefreshed: (token) => refreshed.push(token),
  });
  return { storage, refreshed, refresh };
}

test('concurrent callers share one exchange and the new pair is stored', async () => {
  let calls = 0;
  const { storage, refreshed, refresh } = setup({
    exchange: async (token) => {
      calls += 1;
      assert.equal(token, 'old-refresh');
      return { access_token: 'new-access', refresh_token: 'new-refresh' };
    },
  });

  const results = await Promise.all([refresh(), refresh(), refresh()]);

  assert.equal(calls, 1);
  assert.deepEqual(results.map((r) => ({ ...r })), Array(3).fill({ status: 'refreshed', token: 'new-access' }));
  assert.equal(storage.values.get('refreshToken'), 'new-refresh');
  assert.deepEqual(refreshed, ['new-access']);
  await refresh();
  assert.equal(calls, 2);
});

test('a rejected refresh token signs out but a network failure keeps the session', async () => {
  const rejected = setup({ exchange: async () => { throw { status: 401 }; } });
  assert.equal((await rejected.refresh()).status, 'invalid');

  const offline = setup({ exchange: async () => { throw { status: undefined }; } });
  assert.equal((await offline.refresh()).status, 'unavailable');
  assert.equal(offline.storage.values.get('accessToken'), 'old-access');
});

test('a token already rotated by another tab is adopted instead of signing out', async () => {
  const { storage, refreshed, refresh } = setup({
    exchange: async () => {
      storage.values.set('accessToken', 'tab-access');
      storage.values.set('refreshToken', 'tab-refresh');
      throw { status: 401 };
    },
  });

  assert.deepEqual({ ...(await refresh()) }, { status: 'refreshed', token: 'tab-access' });
  assert.deepEqual(refreshed, ['tab-access']);
});

test('sessions from before refresh tokens report that they cannot be renewed', async () => {
  let called = false;
  const { refresh } = setup({ exchange: async () => { called = true; }, initial: { accessToken: 'old-access' } });
  assert.equal((await refresh()).status, 'invalid');
  assert.equal(called, false);
});
