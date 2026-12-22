const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/yes24Book.ts'), 'utf8');
const context = { exports: {} };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const { chooseDescription, yes24Facts } = context.exports;

const yes24 = { pages: 336, starScore: 9.1, introduction: '끝까지 있는 소개.', tableOfContents: null, link: 'https://www.yes24.com/product/goods/1' };

test('a cut-off description is replaced by the full one', () => {
  assert.equal(chooseDescription('중간에 끊긴 소개가 있는', false, yes24), '끝까지 있는 소개.');
});

test('our description stays when it has its own source or Yes24 has nothing better', () => {
  assert.equal(chooseDescription('사서가 쓴 소개', true, yes24), '사서가 쓴 소개');
  assert.equal(chooseDescription('카카오 소개', false, null), '카카오 소개');
  assert.equal(chooseDescription('카카오 소개', false, { ...yes24, introduction: null }), '카카오 소개');
  assert.equal(chooseDescription('더 긴 카카오 소개입니다', false, { ...yes24, introduction: '짧은...' }), '더 긴 카카오 소개입니다');
});

test('the rating names Yes24 and its scale, and missing facts are left out', () => {
  assert.deepEqual([...yes24Facts(yes24)].map(fact => fact.text), ['336쪽', '예스24 ★ 9.1/10']);
  assert.equal(yes24Facts({ ...yes24, pages: null, starScore: null }).length, 0);
  assert.equal(yes24Facts(null).length, 0);
});
