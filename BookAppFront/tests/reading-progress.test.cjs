const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/readingProgress.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { readingProgress, parsePage } = context.exports;
const plain = value => JSON.parse(JSON.stringify(value));

test('progress shows a percentage only when the total is known', () => {
  assert.equal(readingProgress(null, 336), null);
  assert.deepEqual(plain(readingProgress(120, 336)), { text: '336쪽 중 120쪽 · 35%', percent: 35, finished: false });
  assert.deepEqual(plain(readingProgress(120, null)), { text: '120쪽까지 읽음', percent: null, finished: false });
});

test('only the last page counts as finished', () => {
  assert.equal(readingProgress(335, 336).percent, 99);
  assert.equal(readingProgress(335, 336).finished, false);
  assert.equal(readingProgress(336, 336).finished, true);
  assert.equal(readingProgress(400, 336).percent, 100);
});

test('page input rejects text and pages past the end', () => {
  assert.deepEqual(plain(parsePage(' 120 ', 336)), { page: 120 });
  assert.deepEqual(plain(parsePage('0', 336)), { page: 0 });
  assert.deepEqual(plain(parsePage('900', null)), { page: 900 });
  assert.ok(parsePage('337', 336).error.includes('336쪽'));
  for (const input of ['', '12.5', '-3', '열쪽']) assert.ok(parsePage(input, 336).error);
});
