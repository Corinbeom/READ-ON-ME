const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/bookContents.ts'), 'utf8');
const context = { exports: {} };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const parse = text => JSON.parse(JSON.stringify(context.exports.parseContents(text)));
const pairs = text => parse(text).map(entry => [entry.title, entry.page]);

test('page numbers written after the titles are split off', () => {
  assert.deepEqual(pairs('첫 단편 007\n둘째 단편 045\n셋째 단편 097\n\n해설 | 평론가'),
    [['첫 단편', 7], ['둘째 단편', 45], ['셋째 단편', 97], ['해설 | 평론가', null]]);
  assert.deepEqual(pairs('01-10쪽\n02-34쪽'), [['01', 10], ['02', 34]]);
});

test('numbers that belong to the title stay in it', () => {
  assert.deepEqual(pairs('Chapter 1\nChapter 2\nChapter 3'), [['Chapter 1', null], ['Chapter 2', null], ['Chapter 3', null]]);
  assert.deepEqual(pairs('서울 1964\n봄\n여름\n가을'), [['서울 1964', null], ['봄', null], ['여름', null], ['가을', null]]);
  assert.deepEqual(pairs('어느 숲 9'), [['어느 숲 9', null]]);
  assert.deepEqual(pairs('2020 겨울 300\n2021 봄 20'), [['2020 겨울 300', null], ['2021 봄 20', null]]);
});

test('parts and titles with bulleted lines under them become headings', () => {
  assert.deepEqual(parse('제1부\n\n아침\n점심\n\n제2부\n\n저녁').map(({ title, level, gap }) => [title, level, gap]), [
    ['제1부', 'heading', false], ['아침', 'item', false], ['점심', 'item', false],
    ['제2부', 'heading', true], ['저녁', 'item', false],
  ]);
  assert.deepEqual(parse('1. 탐사\nㆍ 환영합니다\nㆍ일지').map(({ title, level }) => [title, level]),
    [['1. 탐사', 'heading'], ['환영합니다', 'sub'], ['일지', 'sub']]);
  assert.equal(parse('부모의 말')[0].level, 'item');
});

test('extra spaces and blank lines go away but every line is kept', () => {
  assert.deepEqual(pairs('\n 3. 예수  옆에\r\n\n\n에필로그 \n'), [['3. 예수 옆에', null], ['에필로그', null]]);
});
