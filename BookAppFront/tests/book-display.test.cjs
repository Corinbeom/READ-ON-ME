const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = readFileSync(path.join(__dirname, '../src/utils/bookDisplay.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { displayBookTitle, displayAuthors, displayRankingDate, displayEdition } = context.exports;

test('library titles drop the catalog subtitle and trailing slash', () => {
  assert.equal(displayBookTitle('소년이 온다 :한강 장편소설 '), '소년이 온다');
  assert.equal(displayBookTitle('소셜+테이너 :시대와 소통하는 대중문화예술인 19명을 만나다 /'), '소셜+테이너');
  assert.equal(displayBookTitle('너 때문에 회사 가기 싫어 : 꼴 보기 싫은 직장 내 진상 대처법'), '너 때문에 회사 가기 싫어');
});
test('titles that use a colon as part of the name stay whole', () => {
  assert.equal(displayBookTitle('Re:Zero'), 'Re:Zero');
  assert.equal(displayBookTitle('채식주의자'), '채식주의자');
  assert.equal(displayBookTitle(null), '');
});
test('author roles and semicolons become a plain name list', () => {
  assert.equal(displayAuthors('지은이: 한강'), '한강');
  assert.equal(displayAuthors('김다노 글;남수현 그림'), '김다노 글, 남수현 그림');
  assert.equal(displayAuthors(['한강']), '한강');
  assert.equal(displayAuthors(undefined), '');
});
test('ranking dates read the same from a LocalDate array or an ISO string', () => {
  assert.equal(displayRankingDate([2026, 12, 7]), '12월 7일');
  assert.equal(displayRankingDate('2026-12-07'), '12월 7일');
  assert.equal(displayRankingDate('2026127'), '');
  assert.equal(displayRankingDate(undefined), '');
});
test('search results name the publisher and year so editions are told apart', () => {
  assert.equal(displayEdition({ publisher: '창비', datetime: '2022-03-28T00:00:00.000+09:00' }), '창비 · 2022년');
  assert.equal(displayEdition({ publisher: '창비', datetime: '' }), '창비');
  assert.equal(displayEdition({}), '');
});
