const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/notificationToast.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { toastFromNotification, toastFromPush } = context.exports;

test('a library alert opens its book; other alerts open the inbox', () => {
  const library = toastFromNotification({ id: 7, type: 'LIBRARY_AVAILABLE', message: '『소년이 온다』 지금 정독도서관에서 빌릴 수 있어요', read: false, createdAt: '', bookIsbn: '9788936434120' });
  assert.equal(library.title, '대출 가능해졌어요');
  assert.equal(library.target, '/book/9788936434120');
  const like = toastFromNotification({ id: 8, type: 'REVIEW_LIKED', message: '리뷰에 좋아요', read: false, createdAt: '' });
  assert.equal(like.title, '새 알림');
  assert.equal(like.target, '/notifications');
});

test('a push handed over by the service worker drops the push-open marker', () => {
  assert.equal(toastFromPush({ nid: 3, title: '대출 가능해졌어요', body: 'b', url: '/book/9788936434120?nid=3' }).target, '/book/9788936434120');
  assert.equal(toastFromPush({ nid: 3, body: 'b', url: '/book/1?nid=3&x=1' }).target, '/book/1?x=1');
  assert.equal(toastFromPush({ nid: 3, body: 'b', url: 'https://evil.example/' }).target, '/notifications');
  assert.equal(toastFromPush({ body: 'no id' }), null);
});

function loadWorker(userAgent) {
  const handlers = {};
  const shown = [];
  const posted = [];
  let windows = [];
  const self = {
    navigator: { userAgent },
    location: { origin: 'https://readonme.example' },
    addEventListener: (name, handler) => { handlers[name] = handler; },
    skipWaiting: () => {},
    clients: { matchAll: async () => windows, claim: async () => {} },
    registration: { showNotification: async (title, options) => { shown.push({ title, options }); } },
  };
  vm.runInNewContext(readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8'), { self, URL });
  const push = async (payload) => {
    let work;
    handlers.push({ data: { json: () => payload }, waitUntil: (promise) => { work = promise; } });
    await work;
  };
  const tab = (visibilityState) => ({ url: 'https://readonme.example/my-library', visibilityState, postMessage: (m) => posted.push(m) });
  return { push, shown, posted, setWindows: (list) => { windows = list; }, tab };
}

const chrome = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36';
const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const payload = { nid: 5, title: '대출 가능해졌어요', body: '『소년이 온다』 지금 정독도서관에서 빌릴 수 있어요', url: '/book/9788936434120?nid=5' };

test('while the app is on screen the alert becomes a toast, not a device notification', async () => {
  const worker = loadWorker(chrome);
  worker.setWindows([worker.tab('visible')]);
  await worker.push(payload);
  assert.equal(worker.shown.length, 0);
  assert.equal(worker.posted[0].type, 'readonme-push');
  assert.equal(worker.posted[0].payload.nid, 5);
});

test('with the app closed or hidden the device notification is shown', async () => {
  const worker = loadWorker(chrome);
  worker.setWindows([worker.tab('hidden')]);
  await worker.push(payload);
  worker.setWindows([]);
  await worker.push(payload);
  assert.equal(worker.shown.length, 2);
  assert.equal(worker.shown[0].options.data.url, '/book/9788936434120?nid=5');
  assert.equal(worker.posted.length, 0);
});

test('Safari always shows the notification so its subscription is not revoked', async () => {
  const worker = loadWorker(safari);
  worker.setWindows([worker.tab('visible')]);
  await worker.push(payload);
  assert.equal(worker.shown.length, 1);
});
