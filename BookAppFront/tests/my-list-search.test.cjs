const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/myListSearch.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { countToRead, myListToggle, myListFallbackNotice } = context.exports;

test('the to-read count comes from the library response or stays unknown', () => {
  assert.equal(countToRead({ toReadBooks: [{}, {}, {}], readingBooks: [] }), 3);
  assert.equal(countToRead({}), null);
  assert.equal(countToRead(undefined), null);
});

test('the toggle starts on with two books and stays off and disabled below that', () => {
  assert.deepEqual({ ...myListToggle(2, null) }, { available: true, on: true });
  assert.deepEqual({ ...myListToggle(10, false) }, { available: true, on: false });
  assert.deepEqual({ ...myListToggle(1, true) }, { available: false, on: false });
  assert.deepEqual({ ...myListToggle(null, null) }, { available: false, on: false });
});

test('only my-list fallbacks explain why new books were picked', () => {
  assert.match(myListFallbackNotice('MY_LIST_NO_MATCH'), /내 목록에 맞는 책이 없어/);
  assert.match(myListFallbackNotice('MY_LIST_TOO_SMALL'), /두 권보다 적어/);
  assert.ok(myListFallbackNotice('MY_LIST_PARTIAL'));
  assert.equal(myListFallbackNotice('NONE'), null);
  assert.equal(myListFallbackNotice(null), null);
});
