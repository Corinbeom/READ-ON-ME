const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/webPushSupport.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {}, atob, Uint8Array };
vm.runInNewContext(outputText, context);
const { pushEnvironment, isIosUserAgent, base64UrlToBytes, watchNoticeText } = context.exports;

const desktop = { hasNotification: true, hasServiceWorker: true, hasPushManager: true, isIos: false, standalone: false };

test('desktop browsers with the Push API can subscribe', () => {
  assert.equal(pushEnvironment(desktop), 'supported');
  assert.equal(pushEnvironment({ ...desktop, hasPushManager: false }), 'unsupported');
});

test('iPhone Safari needs the home-screen app before it can receive pushes', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15';
  assert.equal(isIosUserAgent(iphone), true);
  assert.equal(isIosUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isIosUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(pushEnvironment({ ...desktop, isIos: true, standalone: false }), 'ios-needs-home-screen');
  assert.equal(pushEnvironment({ ...desktop, isIos: true, standalone: true }), 'supported');
  assert.match(watchNoticeText['ios-home-screen'], /홈 화면에 추가/);
  assert.match(watchNoticeText['inbox-only'], /알림함에만/);
});

test('VAPID keys decode from base64url without padding', () => {
  const bytes = base64UrlToBytes('AQID_-8');
  assert.deepEqual([...bytes], [1, 2, 3, 255, 239]);
});
